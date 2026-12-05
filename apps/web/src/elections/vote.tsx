import { formatVoterCode, normalizeVoterCode, plural, voterCodePattern } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { api, apiError } from "../app/api";
import { useFeedback } from "../components/Feedback";
import { HelpButton } from "../components/HelpButton";
import { Loading } from "../components/Loading";
import { useLiveInvalidate } from "./live";

const errorOf = (res: Response) => apiError(res, "Não foi possível registrar. Tente de novo ou procure a mesa.");

// O código fica só nesta aba (sessionStorage): num celular emprestado, fechar a aba já sai.
const storage = {
  get: () => {
    try {
      return sessionStorage.getItem("voter-code") ?? "";
    } catch {
      return "";
    }
  },
  set: (v: string) => {
    try {
      if (v) sessionStorage.setItem("voter-code", v);
      else sessionStorage.removeItem("voter-code");
    } catch {
      /* sem armazenamento: vale até recarregar */
    }
  },
};

// Link pessoal (/votar#codigo=ABC123): só preenche o campo. Entrar marca presença, então continua sendo um toque da pessoa.
const linkedCode = () => normalizeVoterCode(new URLSearchParams(window.location.hash.slice(1)).get("codigo") ?? "");

export function VotePage() {
  const [linked] = useState(linkedCode);
  // Um link pessoal vence o código guardado: no mesmo aparelho, quem abre o próprio link não cai na cédula de outro.
  const [code, setCode] = useState(() => (linked ? "" : storage.get()));
  const save = (v: string) => {
    storage.set(v);
    setCode(v);
  };
  useEffect(() => {
    if (!linked) return;
    storage.set("");
    // Tira o código da barra de endereço e do histórico.
    history.replaceState(history.state, "", window.location.pathname + window.location.search);
  }, [linked]);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-start gap-4 bg-base-200 px-4 py-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="m-0">Votação</h1>
        <HelpButton />
      </div>
      {code ? <Ballot code={code} onExit={() => save("")} /> : <Enter initial={linked} onEnter={save} />}
    </main>
  );
}

type VoterState = Awaited<ReturnType<Awaited<ReturnType<typeof api.public.voting.$get>>["json"]>>;

function Enter({ initial, onEnter }: { initial: string; onEnter: (code: string) => void }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(initial);
  const enter = useMutation({
    mutationFn: async (code: string) => {
      const res = await api.public.voting.entrar.$post({ json: { code } });
      if (!res.ok) throw await errorOf(res);
      return { code, state: (await res.json()) as VoterState };
    },
    onSuccess: ({ code, state }) => {
      queryClient.setQueryData(["vote", code], state);
      onEnter(code);
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    enter.mutate(normalizeVoterCode(value));
  }
  const code = normalizeVoterCode(value);
  return (
    <form onSubmit={submit} className="card bg-base-100">
      <div className="card-body gap-3">
        <label htmlFor="code" className="mt-0 text-base">
          Seu código (6 letras e números)
        </label>
        <p id="code-hint" className="text-sm text-base-content/70">
          Recebido da mesa. Se não tiver, procure a mesa.
        </p>
        <input
          id="code"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="input-lg text-center font-mono text-3xl tracking-widest uppercase"
          maxLength={7}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus
          required
          aria-describedby={enter.error ? "code-hint code-error" : "code-hint"}
          aria-invalid={enter.error ? true : undefined}
        />
        {enter.error && (
          <p id="code-error" role="alert">
            {enter.error.message}
          </p>
        )}
        <button type="submit" className="btn-lg" disabled={!voterCodePattern.test(code) || enter.isPending}>
          {enter.isPending ? "Entrando…" : "Entrar"}
        </button>
      </div>
    </form>
  );
}

function Waiting({ ok, title, children }: { ok?: boolean; title: string; children?: ReactNode }) {
  const Icon = ok ? CheckCircle2 : Clock;
  return (
    <section role="status" className={`card bg-base-100 text-base-content ${ok ? "border-2 border-success" : ""}`}>
      <div className="card-body items-center gap-2 text-center">
        <Icon aria-hidden className={`size-14 ${ok ? "text-success" : "text-base-content/50"}`} />
        <h2 className="m-0">{title}</h2>
        {children}
        <p className="text-sm text-base-content/70">
          Você pode fechar esta tela ou aguardar a próxima etapa. Ela atualiza sozinha.
        </p>
      </div>
    </section>
  );
}

// Cédula ou indicação na tela, ainda sem envio.
const choosing = (d?: VoterState) => {
  const st = d?.stage;
  return (
    !!d?.voter.present &&
    !!st &&
    ((st.kind === "round" && !st.votedAt) || (st.kind === "nomination" && !st.mine.length))
  );
};

function Ballot({ code, onExit }: { code: string; onExit: () => void }) {
  const queryClient = useQueryClient();
  const { confirm } = useFeedback();
  const [choice, setChoice] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [sendError, setSendError] = useState("");
  const headers = { "x-voter-code": code };

  const state = useQuery({
    queryKey: ["vote", code],
    retry: false,
    // Os avisos SSE atualizam na hora; isto é só a rede de proteção, e só enquanto espera (com a cédula na tela, nada muda por baixo da escolha).
    refetchInterval: (q) => (choosing(q.state.data) ? false : 30_000),
    queryFn: async () => {
      const res = await api.public.voting.$get(undefined, { headers });
      if (!res.ok) {
        const err = await errorOf(res);
        if (err.code === "voter_unknown") onExit();
        throw err;
      }
      return res.json();
    },
  });
  // A mesa abriu ou fechou uma etapa: a tela muda na hora. Sem SSE (túnel rápido), busca a cada 5 s, mas não com a cédula
  // na tela: 200 celulares escolhendo dariam ~40 requisições/s. Se a etapa fechar, o envio avisa ("closed").
  useLiveInvalidate("/api/public/voting/stream", ["vote", code], choosing(state.data) ? 0 : 5000, headers);

  const send = useMutation({
    mutationFn: async (call: () => Promise<Response>) => {
      const res = await call();
      if (!res.ok) throw await errorOf(res);
      return (await res.json()) as VoterState;
    },
    onSuccess: (data) => {
      setSendError("");
      setChoice("");
      setPicked([]);
      queryClient.setQueryData(["vote", code], data);
    },
    onError: (e: Error) => {
      setSendError(e.message);
      return queryClient.invalidateQueries({ queryKey: ["vote", code] });
    },
  });

  if (state.isPending) return <Loading />;
  if (state.isError)
    return (
      <p role="alert" className="alert alert-error alert-soft">
        {state.error.message}
      </p>
    );
  const s = state.data;
  const st = s.stage;

  let body: ReactNode;
  if (!s.voter.present) {
    body = (
      <Waiting title="Presença não confirmada">
        <p>A mesa registrou você como ausente. Procure a mesa para votar.</p>
      </Waiting>
    );
  } else if (st?.kind === "nomination" && st.mine.length) {
    body = (
      <Waiting ok title="Indicações registradas">
        <p>
          {st.officeName}: {st.mine.join(", ")}
        </p>
      </Waiting>
    );
  } else if (st?.kind === "nomination") {
    const term = search.trim().toLowerCase();
    const names = new Map(st.options.map((o) => [o.id, o.name]));
    const toggle = (id: string) =>
      setPicked(
        picked.includes(id)
          ? picked.filter((p) => p !== id)
          : picked.length < st.maxNominations
            ? [...picked, id]
            : picked,
      );
    body = (
      <form
        className="card bg-base-100"
        onSubmit={async (e) => {
          e.preventDefault();
          const who = picked.map((p) => names.get(p)).join(", ");
          if (
            await confirm({
              title: "Confirmar indicações",
              message: `Você vai indicar ${who} para ${st.officeName}. Não será possível alterar.`,
              confirmLabel: "Enviar indicações",
            })
          )
            send.mutate(() =>
              api.public.voting.indicar.$post({ json: { officeId: st.officeId, nominees: picked } }, { headers }),
            );
        }}
      >
        <div className="card-body gap-3">
          <h2 className="m-0">Indicações para {st.officeName}</h2>
          <p>
            Marque{" "}
            {st.maxNominations === 1 ? "o nome que você indica" : `até ${st.maxNominations} nomes que você indica`}.
            Depois toque em Enviar.
          </p>
          <p className="text-sm text-base-content/70" aria-live="polite">
            {picked.length} de {st.maxNominations} marcados
          </p>
          {st.options.length > 15 && (
            <input
              type="search"
              placeholder="Buscar nome"
              aria-label="Buscar nome"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <fieldset className="grid gap-2">
            <legend className="sr-only">Nomes</legend>
            {st.options.map((o) => (
              <label
                key={o.id}
                className={`flex min-h-12 items-center gap-3 rounded-box border border-base-300 px-3 font-normal ${term && !o.name.toLowerCase().includes(term) ? "hidden" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={picked.includes(o.id)}
                  disabled={!picked.includes(o.id) && picked.length >= st.maxNominations}
                  onChange={() => toggle(o.id)}
                />
                <span className="text-base">{o.name}</span>
              </label>
            ))}
          </fieldset>
          <button type="submit" className="btn-lg sticky bottom-2" disabled={!picked.length || send.isPending}>
            {picked.length ? "Enviar indicações" : "Marque ao menos um nome"}
          </button>
        </div>
      </form>
    );
  } else if (st?.kind === "round" && st.votedAt) {
    const at = new Date(st.votedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    body = (
      <Waiting ok title="Voto registrado">
        <p>
          {st.officeName} · {st.number}º escrutínio · às {at}
        </p>
      </Waiting>
    );
  } else if (st?.kind === "round") {
    const label = choice === "blank" ? "em branco" : st.candidates.find((c) => c.id === choice)?.name;
    body = (
      <form
        className="card bg-base-100"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await confirm({
              title: "Confirmar voto",
              message: `Seu voto para ${st.officeName}: ${label}. Não será possível alterar.`,
              confirmLabel: "Confirmar voto",
            })
          )
            send.mutate(() =>
              api.public.voting.votar.$post({ json: { roundId: st.roundId, option: choice } }, { headers }),
            );
        }}
      >
        <div className="card-body gap-3">
          <h2 className="m-0">
            {st.officeName} · {st.number}º escrutínio
          </h2>
          <p>Toque no nome de quem você vota. Depois toque em Confirmar voto.</p>
          <fieldset className="grid gap-2">
            <legend className="text-sm text-base-content/70">
              {plural(st.candidates.length, "candidato", "candidatos")}
            </legend>
            {st.candidates.map((c) => (
              <label
                key={c.id}
                className="flex min-h-12 items-center gap-3 rounded-box border border-base-300 px-3 font-normal"
              >
                <input
                  type="radio"
                  name="option"
                  value={c.id}
                  checked={choice === c.id}
                  onChange={() => setChoice(c.id)}
                  required
                />
                <span className="text-base font-semibold">{c.name}</span>
              </label>
            ))}
            <label className="flex min-h-12 items-center gap-3 rounded-box border border-dashed border-base-300 px-3 font-normal">
              <input
                type="radio"
                name="option"
                value="blank"
                checked={choice === "blank"}
                onChange={() => setChoice("blank")}
                required
              />
              <span className="text-base">Voto em branco</span>
            </label>
          </fieldset>
          <button type="submit" className="btn-lg sticky bottom-2" disabled={!choice || send.isPending}>
            {choice ? "Confirmar voto" : "Escolha uma opção para continuar"}
          </button>
        </div>
      </form>
    );
  } else {
    body = (
      <Waiting title="Nenhuma votação aberta agora">
        <p>Quando a mesa abrir a próxima etapa, ela aparece aqui.</p>
      </Waiting>
    );
  }

  return (
    <>
      <p>
        <strong>{s.voter.name}</strong>
        <br />
        <span className="text-sm text-base-content/70">
          {s.election} · {s.organization}
        </span>
      </p>
      {sendError && (
        <p role="alert" className="alert alert-error alert-soft">
          {sendError}
        </p>
      )}
      {body}
      <p className="text-center text-sm text-base-content/70">
        Código {formatVoterCode(code)}. Não é você?{" "}
        <button type="button" className="btn-ghost btn-xs min-h-8" onClick={onExit}>
          Sair
        </button>
      </p>
    </>
  );
}
