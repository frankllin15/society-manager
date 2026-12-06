import {
  type BoardMemberInput,
  boardMemberSchema,
  isBoardYear,
  type MandateRole,
  mandateRoles,
  roleLabels,
  today,
} from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { Trash2, Users } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api, apiError, ok } from "../app/api";
import { authClient } from "../app/auth-client";
import { currentYear, useOrgYear } from "../app/org-year";
import { usePeople } from "../app/queries";
import { useAction } from "../app/use-action";
import { EmptyState } from "../components/EmptyState";
import { useFeedback } from "../components/Feedback";
import { Field, selectedValue } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

export function BoardPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/diretoria" });
  const session = authClient.useSession();
  const { year } = useOrgYear();
  // Só a diretoria atual e a eleita podem ser alteradas; as anteriores ficam para consulta.
  const editable = isBoardYear(year, today());
  const [draft, setDraft] = useState<{ personId: string; role: MandateRole }>({ personId: "", role: "vice_president" });
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const act = useAction((text) => setMessage(text ? { kind: "error", text } : null));
  const queryKey = ["orgs", orgId, "board", year];

  const board = useQuery({
    queryKey,
    queryFn: async () => {
      return ok(api.orgs[":orgId"].board.$get({ param: { orgId }, query: { year: String(year) } }));
    },
  });

  // Qualquer pessoa do cadastro ocupa um cargo; quem tem acesso (gerado na ficha) também entra no sistema.
  const people = usePeople(orgId);
  const inBoard = new Set((board.data ?? []).flatMap((m) => [m.personId, m.userId]));
  const candidates = (people.data ?? []).filter((p) => !inBoard.has(p.id) && !(p.userId && inBoard.has(p.userId)));

  const add = useMutation({
    mutationFn: async (json: BoardMemberInput) => {
      const res = await api.orgs[":orgId"].board.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: async () => {
      setMessage(null);
      const person = candidates.find((p) => p.id === draft.personId);
      toast(
        `${person?.fullName ?? "Pessoa"} agora está na diretoria ${year}. ${
          person?.userId
            ? "O acesso é com o login e a senha de sempre."
            : "Para entrar no sistema, gere o acesso na ficha da pessoa."
        }`,
      );
      setDraft({ personId: "", role: draft.role });
    },
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  // Trocar o cargo direto na lista: o cargo não muda o que a pessoa pode fazer, então não pede confirmação.
  const changeRole = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: MandateRole; name: string }) => {
      const res = await api.orgs[":orgId"].board[":id"].$patch({ param: { orgId, id }, json: { role } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: (_, { role, name }) => {
      setMessage(null);
      toast(`${name}: cargo alterado para ${roleLabels[role]}.`);
    },
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = boardMemberSchema.safeParse({ ...draft, year });
    if (!parsed.success)
      return setMessage({ kind: "error", text: parsed.error.issues[0]?.message ?? "Dados inválidos." });
    add.mutate(parsed.data);
  }

  return (
    <main>
      <PageHeader
        title={`Diretoria ${year}${year === currentYear + 1 ? " (eleita)" : ""}`}
        description="Quem faz parte da diretoria no ano. Quem tem acesso entra no sistema e edita os dados da sociedade."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-label={`Diretoria ${year}`} className="grid content-start gap-3">
          {board.isPending && <Loading />}
          {board.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {board.error.message}
            </p>
          )}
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
                    <th scope="col">Pessoa</th>
                    <th scope="col">Login</th>
                    <th scope="col">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...board.data]
                    .sort((a, b) => mandateRoles.indexOf(a.role) - mandateRoles.indexOf(b.role))
                    .map((m) => (
                      <tr key={m.id}>
                        <td>
                          {editable ? (
                            <select
                              className="select-sm w-auto"
                              aria-label={`Cargo de ${m.personName ?? m.username ?? m.email}`}
                              value={m.role}
                              disabled={changeRole.isPending}
                              onChange={(e) =>
                                changeRole.mutate({
                                  id: m.id,
                                  role: e.target.value as MandateRole,
                                  name: m.personName ?? m.username ?? m.email ?? "",
                                })
                              }
                            >
                              {mandateRoles.map((r) => (
                                <option key={r} value={r}>
                                  {roleLabels[r]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            roleLabels[m.role]
                          )}
                        </td>
                        <td>{m.personName || (m.name && m.name !== m.email ? m.name : "") || m.email || "—"}</td>
                        <td className="break-all text-sm text-base-content/70">
                          {m.userId ? (
                            (m.username ?? m.email ?? "—")
                          ) : (
                            <span className="badge badge-warning badge-soft badge-sm">
                              sem acesso:{" "}
                              <Link
                                to="/sociedades/$orgId/pessoas/$personId"
                                params={{ orgId, personId: m.personId! }}
                                className="link"
                              >
                                gerar na ficha
                              </Link>
                            </span>
                          )}
                        </td>
                        <td className="text-right">
                          {editable && m.userId !== session.data?.user.id && (
                            <button
                              type="button"
                              className="btn-error btn-outline"
                              aria-label={`Remover ${m.personName ?? m.username ?? m.email} da diretoria ${year}`}
                              onClick={() =>
                                act.run({
                                  call: () => api.orgs[":orgId"].board[":id"].$delete({ param: { orgId, id: m.id } }),
                                  ok: "Cargo removido da diretoria.",
                                  confirm: {
                                    message: `Remover ${m.personName ?? m.username ?? m.email} da diretoria ${year}?`,
                                    confirmLabel: "Remover",
                                    danger: true,
                                  },
                                })
                              }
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
            <p
              role={message.kind === "error" ? "alert" : "status"}
              className={`alert alert-soft ${message.kind === "error" ? "alert-error" : "alert-success"}`}
            >
              {message.text}
            </p>
          )}
        </section>

        {editable ? (
          <form onSubmit={submit} aria-labelledby="board-add-title" className="card card-border self-start bg-base-100">
            <div className="card-body gap-3">
              <h2 id="board-add-title" className="card-title mt-0">
                Incluir na diretoria {year}
              </h2>
              <Field
                id="board-person"
                label="Pessoa"
                hint="Quem ainda não tem acesso fica no cargo e entra no sistema depois de “Gerar acesso” na ficha da pessoa."
              >
                <select value={draft.personId} onChange={(e) => setDraft({ ...draft, personId: e.target.value })}>
                  {selectedValue}
                  <option value="">Escolha a pessoa</option>
                  {candidates.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="board-role" label="Cargo">
                <select
                  value={draft.role}
                  onChange={(e) => setDraft({ ...draft, role: e.target.value as MandateRole })}
                >
                  {mandateRoles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabels[r]}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="card-actions justify-end">
                <button type="submit" disabled={add.isPending}>
                  {add.isPending ? "Incluindo…" : "Incluir na diretoria"}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <p role="note" className="alert alert-info alert-soft self-start">
            A diretoria de {year} fica só para consulta. Para incluir alguém, escolha {currentYear} ou {currentYear + 1}{" "}
            no topo.
          </p>
        )}
      </div>
    </main>
  );
}
