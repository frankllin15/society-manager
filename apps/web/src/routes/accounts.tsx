import { accountKindLabels, accountKinds, accountSchema, type AccountInput } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Check, Pencil, Plus, Wallet } from "lucide-react";
import { api, apiError } from "../api";
import { EmptyState } from "../components/EmptyState";
import { Field } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { useFeedback } from "../components/Feedback";

export function AccountsPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/contas" });
  const queryClient = useQueryClient();
  const queryKey = ["orgs", orgId, "accounts"];
  const [draft, setDraft] = useState<AccountInput>({ name: "", kind: "bank" });
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const accounts = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].accounts.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const create = useMutation({
    mutationFn: async (json: AccountInput) => {
      const res = await api.orgs[":orgId"].accounts.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => {
      setDraft({ name: "", kind: "bank" });
      toast("Conta cadastrada.");
      return queryClient.invalidateQueries({ queryKey });
    },
  });

  const rename = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const res = await api.orgs[":orgId"].accounts[":id"].$patch({ param: { orgId, id }, json: { name } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => {
      setEditing(null);
      toast("Conta renomeada.");
      return queryClient.invalidateQueries({ queryKey });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = accountSchema.safeParse(draft);
    setFormError(parsed.success ? null : (parsed.error.issues[0]?.message ?? "Dados inválidos."));
    if (parsed.success) create.mutate(parsed.data);
  }

  return (
    <main>
      <PageHeader title="Contas" description="Lugares onde o dinheiro da sociedade fica guardado, como a conta do banco e o dinheiro em espécie. Todo lançamento do Caixa pertence a uma conta." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-label="Contas cadastradas" className="grid content-start gap-3">
          {accounts.isPending && <Loading />}
          {accounts.isError && <p role="alert" className="alert alert-error alert-soft">{accounts.error.message}</p>}
          {accounts.data?.length === 0 && (
            <EmptyState icon={Wallet}>
              <p>Nenhuma conta cadastrada ainda. Cadastre ao lado a conta do banco e o dinheiro em espécie.</p>
            </EmptyState>
          )}
          {accounts.data && accounts.data.length > 0 && (
            <div className="overflow-x-auto rounded-box border border-base-300 bg-base-100">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Nome</th>
                    <th scope="col">Tipo</th>
                    <th scope="col"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.data.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {editing?.id === a.id ? (
                          <input
                            aria-label={`Novo nome para ${a.name}`}
                            value={editing.name}
                            autoFocus
                            onChange={(e) => setEditing({ id: a.id, name: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") rename.mutate(editing);
                              if (e.key === "Escape") setEditing(null);
                            }}
                          />
                        ) : (
                          a.name
                        )}
                      </td>
                      <td>{accountKindLabels[a.kind]}</td>
                      <td className="text-right">
                        {editing?.id === a.id ? (
                          <button type="button" onClick={() => rename.mutate(editing)} disabled={rename.isPending}>
                            <Check aria-hidden className="size-4" /> Confirmar
                          </button>
                        ) : (
                          <button type="button" onClick={() => setEditing({ id: a.id, name: a.name })}>
                            <Pencil aria-hidden className="size-4" /> Renomear
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rename.isError && <p role="alert" className="alert alert-error alert-soft">{rename.error.message}</p>}
        </section>

        <form onSubmit={submit} aria-labelledby="account-new-title" className="card card-border self-start bg-base-100">
          <div className="card-body gap-3">
            <h2 id="account-new-title" className="card-title mt-0">Nova conta</h2>
            <Field id="account-name" label="Nome" hint="Ex.: Nubank, Dinheiro em espécie">
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field id="account-kind" label="Tipo">
              <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as AccountInput["kind"] })}>
                {accountKinds.map((k) => <option key={k} value={k}>{accountKindLabels[k]}</option>)}
              </select>
            </Field>
            {formError && <p role="alert" className="alert alert-error alert-soft">{formError}</p>}
            {create.isError && <p role="alert" className="alert alert-error alert-soft">{create.error.message}</p>}
            <div className="card-actions justify-end">
              <button type="submit" disabled={create.isPending}>
                <Plus aria-hidden className="size-4" /> Adicionar conta
              </button>
            </div>
          </div>
        </form>
      </div>
    </main>
  );
}
