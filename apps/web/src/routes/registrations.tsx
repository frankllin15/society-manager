import { educationLabels, maritalStatusLabels, sexLabels } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "../components/Feedback";
import { formatDate } from "./people";

type Payload = Record<string, unknown>;

const fieldLabels: [string, string, (v: unknown) => string][] = [
  ["email", "E-mail", String],
  ["phone", "Telefone", String],
  ["birthDate", "Nascimento", (v) => formatDate(String(v))],
  ["sex", "Sexo", (v) => sexLabels[v as keyof typeof sexLabels] ?? String(v)],
  ["maritalStatus", "Estado civil", (v) => maritalStatusLabels[v as keyof typeof maritalStatusLabels] ?? String(v)],
  ["education", "Escolaridade", (v) => educationLabels[v as keyof typeof educationLabels] ?? String(v)],
  ["hasChildren", "Tem filhos", (v) => (v ? "Sim" : "Não")],
  ["disability", "Deficiência", String],
];

function Fields({ payload }: { payload: Payload }) {
  const filled = fieldLabels.filter(([key]) => payload[key] !== null && payload[key] !== undefined && payload[key] !== "");
  if (filled.length === 0) return <p className="text-sm text-zinc-600">Só o nome foi preenchido.</p>;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {filled.map(([key, label, format]) => (
        <div key={key} className="contents">
          <dt className="text-zinc-600">{label}</dt>
          <dd>{format(payload[key])}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RegistrationsPage() {
  const { confirm: ask } = useFeedback();
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/registrations" });
  const queryClient = useQueryClient();
  const queryKey = ["orgs", orgId, "registrations"];
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const data = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].registrations.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const done = () => {
    setError(null);
    return Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"] })]);
  };
  const onError = (e: Error) => setError(e.message);

  const link = useMutation({
    mutationFn: async (action: "create" | "disable") => {
      const res =
        action === "create"
          ? await api.orgs[":orgId"].registrations.link.$post({ param: { orgId } })
          : await api.orgs[":orgId"].registrations.link.$delete({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: done,
    onError,
  });
  const decide = useMutation({
    mutationFn: async ({ id, action, personId }: { id: string; action: "approve" | "reject"; personId?: string }) => {
      const param = { orgId, id };
      const res =
        action === "approve"
          ? await api.orgs[":orgId"].registrations[":id"].approve.$post({ param, json: personId ? { personId } : {} })
          : await api.orgs[":orgId"].registrations[":id"].reject.$post({ param });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: done,
    onError,
  });

  if (data.isPending) return <main><p>Carregando…</p></main>;
  if (data.isError) return <main><p role="alert">{data.error.message}</p></main>;

  const url = data.data.token ? `${window.location.origin}/ficha/${data.data.token}` : null;
  const pending = data.data.requests.filter((r) => r.status === "pending");
  const reviewed = data.data.requests.filter((r) => r.status !== "pending");

  return (
    <main className="min-w-0">
      <h1>Fichas cadastrais</h1>

      <section aria-labelledby="link-title" className="max-w-2xl rounded border border-zinc-200 p-4">
        <h2 id="link-title" className="mt-0">Link da ficha</h2>
        {url ? (
          <>
            <p className="text-sm">Envie este link para os sócios (por exemplo, no grupo). Quem tiver o link consegue enviar uma ficha, mas nada entra no cadastro sem aprovação.</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input aria-label="Link da ficha" readOnly value={url} className="min-w-0 flex-1" onFocus={(e) => e.target.select()} />
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setError("Não foi possível copiar. Selecione o link e copie manualmente."))}
              >
                {copied ? "Copiado" : "Copiar"}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void ask({ message: "Gerar um link novo? O link atual deixa de funcionar.", confirmLabel: "Gerar novo link" }).then((ok) => ok && link.mutate("create"))}>
                Gerar novo link
              </button>
              <button type="button" onClick={() => void ask({ message: "Desativar a ficha? O link atual deixa de funcionar.", confirmLabel: "Desativar", danger: true }).then((ok) => ok && link.mutate("disable"))}>
                Desativar
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm">A ficha está desativada. Ative para gerar um link e enviar aos sócios.</p>
            <button type="button" className="mt-2" onClick={() => link.mutate("create")}>Ativar ficha</button>
          </>
        )}
      </section>

      {error && <p role="alert" className="mt-3">{error}</p>}

      <h2>Aguardando aprovação ({pending.length})</h2>
      {pending.length === 0 && <p className="text-sm text-zinc-600">Nenhuma ficha nova.</p>}
      <ul className="grid max-w-2xl gap-3">
        {pending.map((r) => {
          const name = String(r.payload.fullName);
          return (
            <li key={r.id} className="rounded border border-zinc-300 p-4">
              <h3 className="font-semibold">{name}</h3>
              <p className="mb-2 text-xs text-zinc-600">Enviada em {new Date(r.createdAt).toLocaleString("pt-BR")}</p>
              <Fields payload={r.payload} />
              {r.suggestedPerson && (
                <p className="mt-2 text-sm text-amber-800">Já existe no cadastro: {r.suggestedPerson.fullName}. Atualizar preenche só o que veio na ficha.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.suggestedPerson && (
                  <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: "approve", personId: r.suggestedPerson!.id })}>
                    Atualizar cadastro de {r.suggestedPerson.fullName}
                  </button>
                )}
                <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: "approve" })}>
                  {r.suggestedPerson ? "Criar como pessoa nova" : "Aprovar e cadastrar"}
                </button>
                <button type="button" disabled={decide.isPending} onClick={() => void ask({ message: `Descartar a ficha de ${name}?`, confirmLabel: "Descartar", danger: true }).then((ok) => ok && decide.mutate({ id: r.id, action: "reject" }))}>
                  Descartar
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {reviewed.length > 0 && (
        <details className="mt-6 max-w-2xl">
          <summary className="cursor-pointer font-semibold">Já revisadas ({reviewed.length})</summary>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {reviewed.map((r) => (
              <li key={r.id}>
                {String(r.payload.fullName)} · {r.status === "approved" ? "aprovada" : "descartada"}
                {r.personId && (
                  <>
                    {" · "}
                    <Link to="/orgs/$orgId/people/$personId" params={{ orgId, personId: r.personId }}>ver cadastro</Link>
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}
