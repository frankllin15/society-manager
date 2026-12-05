import { electionCreateSchema, formatDate, plural, today } from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Plus, Vote } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api, ok } from "../app/api";
import { EmptyState } from "../components/EmptyState";
import { Field, FormErrors } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { electionKey } from "./layout";

const toneClass = { success: "badge-success", neutral: "badge-ghost", warning: "badge-warning" } as const;
export function ElectionsPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/eleicoes/" });
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", referenceDate: today(), copyFrom: "" });
  const [errors, setErrors] = useState<string[]>([]);

  const list = useQuery({
    queryKey: electionKey(orgId),
    queryFn: async () => {
      return ok(api.orgs[":orgId"].elections.$get({ param: { orgId } }));
    },
  });

  const create = useMutation({
    mutationFn: async (json: { name: string; referenceDate: string; copyFrom: string | null }) => {
      return ok(api.orgs[":orgId"].elections.$post({ param: { orgId }, json }));
    },
    onSuccess: ({ id }) =>
      navigate({ to: "/sociedades/$orgId/eleicoes/$electionId/cadastro", params: { orgId, electionId: id } }),
    onError: (e: Error) => setErrors([e.message]),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = electionCreateSchema.safeParse({ ...draft, copyFrom: draft.copyFrom || null });
    if (!parsed.success) return setErrors(parsed.error.issues.map((i) => i.message));
    setErrors([]);
    create.mutate({
      name: parsed.data.name,
      referenceDate: parsed.data.referenceDate,
      copyFrom: parsed.data.copyFrom ?? null,
    });
  }

  return (
    <main>
      <PageHeader
        title="Eleições"
        description="Votação da diretoria na assembleia: os sócios ativos votam pelo celular com um código, e a diretoria conduz pelo painel."
        actions={
          <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
            <Plus aria-hidden className="size-4" /> Nova eleição
          </button>
        }
      />
      {list.isPending && <Loading />}
      {list.isError && (
        <p role="alert" className="alert alert-error alert-soft">
          {list.error.message}
        </p>
      )}
      {list.data?.length === 0 && (
        <EmptyState
          icon={Vote}
          action={
            <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
              Criar a primeira eleição
            </button>
          }
        >
          <p>Nenhuma eleição ainda. Ao criar, a lista de eleitores já vem com os sócios ativos do cadastro.</p>
        </EmptyState>
      )}
      {list.data && list.data.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.data.map((e) => (
            <li key={e.id} className="card card-border bg-base-100">
              <div className="card-body gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to="/sociedades/$orgId/eleicoes/$electionId"
                    params={{ orgId, electionId: e.id }}
                    className="text-lg font-semibold"
                  >
                    {e.name}
                  </Link>
                  <span className={`badge ${toneClass[e.phase.tone]}`}>{e.phase.label}</span>
                </div>
                <p className="text-sm text-base-content/70">
                  {e.filled} de {e.offices} {e.offices === 1 ? "cargo preenchido" : "cargos preenchidos"} ·{" "}
                  {plural(e.voters, "eleitor", "eleitores")} · sócios ativos em {formatDate(e.referenceDate)}
                </p>
                <div className="card-actions">
                  <Link
                    className="btn btn-sm min-h-10 btn-primary"
                    to="/sociedades/$orgId/eleicoes/$electionId"
                    params={{ orgId, electionId: e.id }}
                  >
                    Painel
                  </Link>
                  <Link
                    className="btn btn-sm min-h-10"
                    to="/sociedades/$orgId/eleicoes/$electionId/cadastro"
                    params={{ orgId, electionId: e.id }}
                  >
                    Cadastro
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <FormDialog title="Nova eleição" open={open} onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="grid gap-3">
          <Field id="election-name" label="Nome">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Ex.: Eleição da diretoria 2027"
              required
              maxLength={120}
            />
          </Field>
          <Field
            id="election-date"
            label="Sócios ativos em"
            hint="Quem é sócio ativo nesta data entra na lista de eleitores. Dá para mudar até a votação começar."
          >
            <input
              type="date"
              value={draft.referenceDate}
              onChange={(e) => setDraft({ ...draft, referenceDate: e.target.value })}
              required
            />
          </Field>
          <Field id="election-copy" label="Cargos" hint="Os eleitores nunca são copiados: vêm sempre do cadastro.">
            <select value={draft.copyFrom} onChange={(e) => setDraft({ ...draft, copyFrom: e.target.value })}>
              <option value="">Cargos da diretoria (padrão)</option>
              {list.data?.map((e) => (
                <option key={e.id} value={e.id}>
                  Copiar de: {e.name}
                </option>
              ))}
            </select>
          </Field>
          <FormErrors messages={errors} />
          <button type="submit" disabled={create.isPending}>
            {create.isPending ? "Criando…" : "Criar eleição"}
          </button>
        </form>
      </FormDialog>
    </main>
  );
}
