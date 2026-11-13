import { boardMemberSchema, mandateRoles, roleLabels, type BoardMemberInput, type MandateRole } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "../components/Feedback";
import { useOrgYear } from "../org-year";
import { authClient } from "../auth-client";

const boardErrors: Record<string, string> = {
  already_in_board: "Esta pessoa já tem um cargo na diretoria deste ano.",
  cannot_remove_self: "Você não pode remover o próprio mandato.",
  invalid_year: "Só é possível montar a diretoria do ano atual ou do próximo.",
};

async function boardError(res: Response) {
  const body = (await res.clone().json().catch(() => ({}))) as { error?: string };
  return body.error && boardErrors[body.error] ? new Error(boardErrors[body.error]) : apiError(res);
}

export function BoardPage() {
  const { confirm: ask } = useFeedback();
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/board" });
  const queryClient = useQueryClient();
  const session = authClient.useSession();
  const currentYear = new Date().getFullYear();
  const { year } = useOrgYear();
  // Só a diretoria atual e a eleita podem ser alteradas; as anteriores ficam para consulta.
  const editable = year === currentYear || year === currentYear + 1;
  const [draft, setDraft] = useState<{ email: string; role: MandateRole }>({ email: "", role: "vice_president" });
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const queryKey = ["orgs", orgId, "board", year];

  const board = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].board.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const add = useMutation({
    mutationFn: async (json: BoardMemberInput) => {
      const res = await api.orgs[":orgId"].board.$post({ param: { orgId }, json });
      if (!res.ok) throw await boardError(res);
      return res.json();
    },
    onSuccess: async (created) => {
      setMessage({
        kind: "ok",
        text: {
          sent: `${draft.email} incluído. O convite foi enviado por e-mail.`,
          logged: `${draft.email} incluído. O envio de e-mail não está configurado: avise a pessoa para entrar pelo site com este e-mail.`,
          failed: `${draft.email} incluído, mas o e-mail de convite falhou. Avise a pessoa para entrar pelo site com este e-mail.`,
        }[created.invite],
      });
      setDraft({ email: "", role: draft.role });
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.orgs[":orgId"].board[":id"].$delete({ param: { orgId, id } });
      if (!res.ok) throw await boardError(res);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = boardMemberSchema.safeParse({ ...draft, year });
    if (!parsed.success) return setMessage({ kind: "error", text: parsed.error.issues[0]?.message ?? "Dados inválidos." });
    add.mutate(parsed.data);
  }

  return (
    <main>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="mb-0">Diretoria {year}{year === currentYear + 1 ? " (eleita)" : ""}</h1>
      </div>

      {board.isPending && <p>Carregando…</p>}
      {board.isError && <p role="alert">{board.error.message}</p>}
      {board.data?.length === 0 && <p className="mt-4">Nenhum membro cadastrado para {year}.</p>}
      {board.data && board.data.length > 0 && (
        <table className="mt-4 border-collapse text-left [&_td]:border-b [&_td]:border-zinc-200 [&_td]:px-3 [&_td]:py-2 [&_th]:border-b [&_th]:border-zinc-300 [&_th]:px-3 [&_th]:py-2">
          <thead>
            <tr>
              <th scope="col">Cargo</th>
              <th scope="col">E-mail</th>
              <th scope="col"><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {[...board.data]
              .sort((a, b) => mandateRoles.indexOf(a.role) - mandateRoles.indexOf(b.role))
              .map((m) => (
                <tr key={m.id}>
                  <td>{roleLabels[m.role]}</td>
                  <td>{m.email}</td>
                  <td>
                    {editable && m.userId !== session.data?.user.id && (
                      <button
                        type="button"
                        aria-label={`Remover ${m.email} da diretoria ${year}`}
                        onClick={() => void ask({ message: `Remover ${m.email} da diretoria ${year}?`, confirmLabel: "Remover", danger: true }).then((ok) => ok && remove.mutate(m.id))}
                      >
                        Remover
                      </button>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}

      {!editable && <p className="mt-4">A diretoria de {year} fica só para consulta. Para incluir alguém, escolha {currentYear} ou {currentYear + 1} no topo.</p>}
      {editable && (
      <section aria-labelledby="board-add-title">
        <h2 id="board-add-title">Incluir na diretoria {year}</h2>
        <form onSubmit={submit} className="grid max-w-sm gap-1 [&>button]:mt-4 [&>button]:justify-self-start">
          <label htmlFor="board-email">E-mail</label>
          <input id="board-email" type="email" autoComplete="off" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          <label htmlFor="board-role">Cargo</label>
          <select id="board-role" value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as MandateRole })}>
            {mandateRoles.map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}
          </select>
          <button type="submit" disabled={add.isPending}>{add.isPending ? "Incluindo…" : "Incluir e enviar convite"}</button>
        </form>
      </section>
      )}
      {message && <p role={message.kind === "error" ? "alert" : "status"} className="mt-2">{message.text}</p>}
    </main>
  );
}
