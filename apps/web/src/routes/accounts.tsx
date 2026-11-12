import { accountKindLabels, accountKinds, accountSchema, type AccountInput } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { api, apiError } from "../api";

export function AccountsPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/accounts" });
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
      <h1>Contas</h1>
      {accounts.isPending && <p>Carregando…</p>}
      {accounts.isError && <p role="alert">{accounts.error.message}</p>}
      {accounts.data?.length === 0 && <p>Nenhuma conta cadastrada ainda.</p>}
      {accounts.data && accounts.data.length > 0 && (
        <table className="border-collapse text-left [&_td]:border-b [&_td]:border-zinc-200 [&_td]:px-3 [&_td]:py-2 [&_th]:border-b [&_th]:border-zinc-300 [&_th]:px-3 [&_th]:py-2">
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
                <td>
                  {editing?.id === a.id ? (
                    <button type="button" onClick={() => rename.mutate(editing)} disabled={rename.isPending}>Confirmar</button>
                  ) : (
                    <button type="button" onClick={() => setEditing({ id: a.id, name: a.name })}>Renomear</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rename.isError && <p role="alert">{rename.error.message}</p>}

      <h2>Nova conta</h2>
      <form onSubmit={submit} className="grid max-w-sm gap-1 [&>button]:mt-4 [&>button]:justify-self-start">
        <label htmlFor="account-name">Nome</label>
        <input id="account-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Nubank" />
        <label htmlFor="account-kind">Tipo</label>
        <select
          id="account-kind"
          value={draft.kind}
          onChange={(e) => setDraft({ ...draft, kind: e.target.value as AccountInput["kind"] })}
        >
          {accountKinds.map((k) => <option key={k} value={k}>{accountKindLabels[k]}</option>)}
        </select>
        <button type="submit" disabled={create.isPending}>Adicionar conta</button>
        {formError && <p role="alert">{formError}</p>}
        {create.isError && <p role="alert">{create.error.message}</p>}
      </form>
    </main>
  );
}
