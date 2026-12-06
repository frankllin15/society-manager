import {
  type AccountInput,
  accountKindLabels,
  accountKinds,
  accountSchema,
  type CustomCategoryInput,
  customCategorySchema,
  entryCategories,
  manualCategories,
} from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Check, Paperclip, Pencil, Plus, Tags, Trash2, Wallet } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { api, ok } from "../app/api";
import { useAccounts, useCustomCategories } from "../app/queries";
import { useAction } from "../app/use-action";
import { EmptyState } from "../components/EmptyState";
import { useFeedback } from "../components/Feedback";
import { Field } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

export function AccountsPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/contas" });
  const [draft, setDraft] = useState<AccountInput>({ name: "", kind: "bank" });
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const accounts = useAccounts(orgId, true);

  const create = useMutation({
    mutationFn: async (json: AccountInput) => {
      await ok(api.orgs[":orgId"].accounts.$post({ param: { orgId }, json }));
    },
    onSuccess: () => {
      setDraft({ name: "", kind: "bank" });
      toast("Conta cadastrada.");
    },
  });

  const rename = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      await ok(api.orgs[":orgId"].accounts[":id"].$patch({ param: { orgId, id }, json: { name } }));
    },
    onSuccess: () => {
      setEditing(null);
      toast("Conta renomeada.");
    },
  });

  const archive = useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      await ok(api.orgs[":orgId"].accounts[":id"].$patch({ param: { orgId, id }, json: { archived } }));
    },
    onSuccess: (_, { archived }) =>
      toast(archived ? "Conta desativada. Ela sai das listas de lançamento." : "Conta reativada."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = accountSchema.safeParse(draft);
    setFormError(parsed.success ? null : (parsed.error.issues[0]?.message ?? "Dados inválidos."));
    if (parsed.success) create.mutate(parsed.data);
  }

  return (
    <main>
      <PageHeader
        title="Contas"
        description="Lugares onde o dinheiro da sociedade fica guardado, como a conta do banco e o dinheiro em espécie. Todo lançamento do Caixa pertence a uma conta."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-label="Contas cadastradas" className="grid content-start gap-3">
          {accounts.isPending && <Loading />}
          {accounts.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {accounts.error.message}
            </p>
          )}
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
                    <th scope="col">
                      <span className="sr-only">Ações</span>
                    </th>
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
                          <>
                            {a.name}
                            {a.archivedAt && <span className="badge badge-ghost badge-sm ml-2">desativada</span>}
                          </>
                        )}
                      </td>
                      <td>{accountKindLabels[a.kind]}</td>
                      <td className="text-right">
                        {editing?.id === a.id ? (
                          <button type="button" onClick={() => rename.mutate(editing)} disabled={rename.isPending}>
                            <Check aria-hidden className="size-4" /> Confirmar
                          </button>
                        ) : (
                          <div className="flex justify-end gap-1">
                            <button type="button" onClick={() => setEditing({ id: a.id, name: a.name })}>
                              <Pencil aria-hidden className="size-4" /> Renomear
                            </button>
                            <button
                              type="button"
                              className="btn-ghost"
                              disabled={archive.isPending}
                              onClick={() => archive.mutate({ id: a.id, archived: !a.archivedAt })}
                            >
                              {a.archivedAt ? (
                                <>
                                  <ArchiveRestore aria-hidden className="size-4" /> Reativar
                                </>
                              ) : (
                                <>
                                  <Archive aria-hidden className="size-4" /> Desativar
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rename.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {rename.error.message}
            </p>
          )}
          {archive.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {archive.error.message}
            </p>
          )}
          {accounts.data && accounts.data.length > 0 && (
            <p className="text-sm text-base-content/70">
              Conta que não é mais usada pode ser desativada quando o saldo dela estiver zerado. Os lançamentos antigos
              continuam nela.
            </p>
          )}
        </section>

        <form onSubmit={submit} aria-labelledby="account-new-title" className="card card-border self-start bg-base-100">
          <div className="card-body gap-3">
            <h2 id="account-new-title" className="card-title mt-0">
              Nova conta
            </h2>
            <Field id="account-name" label="Nome" hint="Ex.: Nubank, Dinheiro em espécie">
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field id="account-kind" label="Tipo">
              <select
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as AccountInput["kind"] })}
              >
                {accountKinds.map((k) => (
                  <option key={k} value={k}>
                    {accountKindLabels[k]}
                  </option>
                ))}
              </select>
            </Field>
            {formError && (
              <p role="alert" className="alert alert-error alert-soft">
                {formError}
              </p>
            )}
            {create.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {create.error.message}
              </p>
            )}
            <div className="card-actions justify-end">
              <button type="submit" disabled={create.isPending}>
                <Plus aria-hidden className="size-4" /> Adicionar conta
              </button>
            </div>
          </div>
        </form>
      </div>
      <CustomCategories orgId={orgId} />
      <ReceiptStorage orgId={orgId} />
    </main>
  );
}

const driveResults: Record<string, { ok: boolean; message: string }> = {
  conectado: { ok: true, message: "Google Drive conectado. Os próximos comprovantes vão para lá." },
  cancelado: { ok: false, message: "A conexão com o Google Drive foi cancelada. Nada mudou." },
  erro: { ok: false, message: "Não foi possível conectar o Google Drive. Tente de novo." },
};

// Onde ficam os arquivos dos comprovantes: o disco da instância ou o Google Drive da sociedade.
function ReceiptStorage({ orgId }: { orgId: string }) {
  const { toast } = useFeedback();
  const queryKey = ["orgs", orgId, "drive"];
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Volta do Google com ?drive=...: mostra o resultado uma vez e limpa o endereço.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("drive");
    const found = value ? driveResults[value] : undefined;
    if (!found) return;
    if (found.ok) toast(found.message);
    else setResult(found);
    window.history.replaceState(null, "", window.location.pathname);
  }, [toast]);

  const drive = useQuery({
    queryKey,
    queryFn: async () => {
      return ok(api.orgs[":orgId"].drive.$get({ param: { orgId } }));
    },
  });

  const choose = useMutation({
    mutationFn: async (uploadToDrive: boolean) => {
      await ok(api.orgs[":orgId"].drive.$patch({ param: { orgId }, json: { uploadToDrive } }));
    },
    onSuccess: (_, uploadToDrive) => {
      toast(
        uploadToDrive
          ? "Os próximos comprovantes vão para o Google Drive."
          : "Os próximos comprovantes ficam neste computador.",
      );
    },
  });

  const connectHref = `/api/orgs/${orgId}/drive/connect`;
  const connection = drive.data?.connection;

  return (
    <section aria-labelledby="receipt-storage-title" className="card card-border mt-6 bg-base-100">
      <div className="card-body gap-3">
        <h2 id="receipt-storage-title" className="card-title mt-0">
          <Paperclip aria-hidden className="size-5" /> Onde guardar os comprovantes
        </h2>
        <p className="text-sm text-base-content/70">
          Fotos e PDFs anexados no Caixa. Trocar o lugar vale só para os próximos: os comprovantes já anexados continuam
          abrindo de onde foram guardados.
        </p>
        {drive.isPending && <Loading />}
        {drive.isError && (
          <p role="alert" className="alert alert-error alert-soft">
            {drive.error.message}
          </p>
        )}
        {result && (
          <p role="alert" className="alert alert-warning alert-soft">
            {result.message}
          </p>
        )}

        {drive.data && !drive.data.configured && (
          <p>
            Os comprovantes ficam neste computador, junto com o backup. Para usar o Google Drive, quem cuida da
            instância precisa primeiro configurar o acesso do Google (<code>GOOGLE_CLIENT_ID</code> e{" "}
            <code>GOOGLE_CLIENT_SECRET</code>, com o endereço de retorno{" "}
            <code className="break-all">{drive.data.redirectUri}</code>).
          </p>
        )}

        {drive.data?.configured && !connection && (
          <>
            <p>
              Hoje os comprovantes ficam neste computador. Com o Google Drive, eles vão para uma pasta "Comprovantes" na
              conta Google da sociedade.
            </p>
            <div className="card-actions">
              <a className="btn btn-primary" href={connectHref}>
                Conectar Google Drive
              </a>
            </div>
          </>
        )}

        {drive.data?.configured && connection && (
          <>
            <p>
              Google Drive conectado
              {connection.accountEmail ? (
                <>
                  {" "}
                  à conta <strong>{connection.accountEmail}</strong>
                </>
              ) : null}
              .
            </p>
            <fieldset className="fieldset gap-2 text-base" disabled={choose.isPending}>
              <legend className="fieldset-legend">Guardar os próximos comprovantes</legend>
              {[
                { value: true, label: "No Google Drive" },
                { value: false, label: "Neste computador (entra no backup)" },
              ].map((o) => (
                <label key={String(o.value)} className="mt-0 flex items-center gap-2 font-normal">
                  <input
                    type="radio"
                    className="radio radio-sm"
                    name="receipt-storage"
                    checked={connection.uploadToDrive === o.value}
                    onChange={() => choose.mutate(o.value)}
                  />
                  {o.label}
                </label>
              ))}
            </fieldset>
            {choose.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {choose.error.message}
              </p>
            )}
            <p className="text-sm text-base-content/70">
              Os arquivos do Drive não entram no backup deste computador. Se o Drive parar de abrir os comprovantes,{" "}
              <a className="link link-primary" href={connectHref}>
                conecte de novo
              </a>{" "}
              com a mesma conta Google.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

// Categorias próprias: um nome da sociedade sobre uma categoria fixa (que decide entrada/saída e o relatório).
function CustomCategories({ orgId }: { orgId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CustomCategoryInput>({ name: "", category: "event_expense" });
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const list = useCustomCategories(orgId);
  const act = useAction(setError);
  const param = (id: string) => ({ param: { orgId, id } });

  function add(e: FormEvent) {
    e.preventDefault();
    const parsed = customCategorySchema.safeParse(draft);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
    act.run(
      {
        ok: `Categoria "${parsed.data.name}" criada.`,
        call: () => api.orgs[":orgId"]["custom-categories"].$post({ param: { orgId }, json: parsed.data }),
      },
      { onSuccess: () => setDraft({ ...draft, name: "" }) },
    );
  }

  return (
    <section aria-labelledby="custom-categories-title" className="card card-border mt-6 bg-base-100">
      <div className="card-body gap-3">
        <h2 id="custom-categories-title" className="card-title mt-0">
          <Tags aria-hidden className="size-5" /> Categorias próprias
        </h2>
        <p className="text-sm text-base-content/70">
          Nomes da sociedade para organizar o Caixa (ex.: "Lanche do Culto Jovem"). Cada uma fica sobre uma categoria
          fixa, que decide se é entrada ou saída e onde entra no relatório da Federação.
        </p>
        {error && (
          <p role="alert" className="alert alert-error alert-soft">
            {error}
          </p>
        )}
        {list.isPending && <Loading />}
        {list.data && list.data.length > 0 && (
          <ul className="grid gap-1">
            {list.data.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center gap-2 border-b border-base-300 py-1 last:border-b-0"
              >
                {editing?.id === c.id ? (
                  <input
                    aria-label={`Novo nome para ${c.name}`}
                    className="input-sm min-w-0 flex-1"
                    value={editing.name}
                    onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                  />
                ) : (
                  <span className="flex-1">
                    {c.name} <span className="text-sm text-base-content/70">({entryCategories[c.category].label})</span>
                  </span>
                )}
                {editing?.id === c.id ? (
                  <button
                    type="button"
                    className="btn-sm"
                    disabled={act.isPending}
                    onClick={() =>
                      act.run(
                        {
                          ok: "Categoria renomeada.",
                          call: () =>
                            api.orgs[":orgId"]["custom-categories"][":id"].$patch({
                              ...param(c.id),
                              json: { name: editing.name },
                            }),
                        },
                        { onSuccess: () => setEditing(null) },
                      )
                    }
                  >
                    <Check aria-hidden className="size-4" /> Confirmar
                  </button>
                ) : (
                  <button type="button" className="btn-sm" onClick={() => setEditing({ id: c.id, name: c.name })}>
                    <Pencil aria-hidden className="size-4" /> Renomear
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  aria-label={`Excluir a categoria ${c.name}`}
                  disabled={act.isPending}
                  onClick={() =>
                    act.run({
                      ok: "Categoria excluída. Os lançamentos ficaram com a categoria fixa.",
                      call: () => api.orgs[":orgId"]["custom-categories"][":id"].$delete(param(c.id)),
                      confirm: {
                        message: `Excluir "${c.name}"? Os lançamentos dela continuam no Caixa, com a categoria ${entryCategories[c.category].label}.`,
                        confirmLabel: "Excluir",
                        danger: true,
                      },
                    })
                  }
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="flex flex-wrap items-end gap-2">
          <Field id="custom-category-name" label="Nome" className="min-w-0 flex-1 basis-48">
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </Field>
          <Field id="custom-category-base" label="Sobre a categoria">
            <select
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value as CustomCategoryInput["category"] })}
            >
              {(["in", "out"] as const).map((d) => (
                <optgroup key={d} label={d === "in" ? "Entradas" : "Saídas"}>
                  {manualCategories
                    .filter((c) => c.direction === d)
                    .map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <button type="submit" disabled={act.isPending}>
            <Plus aria-hidden className="size-4" /> Criar categoria
          </button>
        </form>
      </div>
    </section>
  );
}
