import { boardMemberSchema, mandateRoles, roleLabels, type BoardMemberInput, type MandateRole } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Trash2, Users } from "lucide-react";
import { api, apiError } from "../api";
import { EmptyState } from "../components/EmptyState";
import { Field } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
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
  const { confirm: ask, toast } = useFeedback();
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
    onSuccess: () => {
      setMessage(null);
      toast("Removido(a) da diretoria.");
      return queryClient.invalidateQueries({ queryKey });
    },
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
      <PageHeader
        title={`Diretoria ${year}${year === currentYear + 1 ? " (eleita)" : ""}`}
        description="Quem faz parte da diretoria no ano e, por isso, pode entrar no sistema e editar os dados da sociedade."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-label={`Diretoria ${year}`} className="grid content-start gap-3">
          {board.isPending && <Loading />}
          {board.isError && <p role="alert" className="alert alert-error alert-soft">{board.error.message}</p>}
          {board.data?.length === 0 && (
            <EmptyState icon={Users}>
              <p>Nenhum membro cadastrado para {year}.</p>
            </EmptyState>
          )}
          {board.data && board.data.length > 0 && (
            <div className="overflow-x-auto rounded-box border border-base-300 bg-base-100">
              <table className="table">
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
                        <td className="break-all">{m.email}</td>
                        <td className="text-right">
                          {editable && m.userId !== session.data?.user.id && (
                            <button
                              type="button"
                              className="btn-error btn-outline"
                              aria-label={`Remover ${m.email} da diretoria ${year}`}
                              onClick={() => void ask({ message: `Remover ${m.email} da diretoria ${year}?`, confirmLabel: "Remover", danger: true }).then((ok) => ok && remove.mutate(m.id))}
                            >
                              <Trash2 aria-hidden className="size-4" /> Remover
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
          {message && (
            <p role={message.kind === "error" ? "alert" : "status"} className={`alert alert-soft ${message.kind === "error" ? "alert-error" : "alert-success"}`}>
              {message.text}
            </p>
          )}
        </section>

        {editable ? (
          <form onSubmit={submit} aria-labelledby="board-add-title" className="card card-border self-start bg-base-100">
            <div className="card-body gap-3">
              <h2 id="board-add-title" className="card-title mt-0">Incluir na diretoria {year}</h2>
              <Field id="board-email" label="E-mail" hint="A pessoa recebe um convite neste e-mail.">
                <input type="email" autoComplete="off" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
              </Field>
              <Field id="board-role" label="Cargo">
                <select value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as MandateRole })}>
                  {mandateRoles.map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}
                </select>
              </Field>
              <div className="card-actions justify-end">
                <button type="submit" disabled={add.isPending}>{add.isPending ? "Incluindo…" : "Incluir e enviar convite"}</button>
              </div>
            </div>
          </form>
        ) : (
          <p role="note" className="alert alert-info alert-soft self-start">
            A diretoria de {year} fica só para consulta. Para incluir alguém, escolha {currentYear} ou {currentYear + 1} no topo.
          </p>
        )}
      </div>
    </main>
  );
}
