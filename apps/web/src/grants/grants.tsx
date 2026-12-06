import { formatAmount, formatBRL, formatDate, type GrantInput, grantSchema, parseBRL } from "@sm/shared";
import { useMutation } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { Pencil, PiggyBank, Trash2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { api, ok } from "../app/api";
import { useOrgYear } from "../app/org-year";
import { useActivities, useGrants } from "../app/queries";
import { useAction } from "../app/use-action";
import { EmptyState } from "../components/EmptyState";
import { useFeedback } from "../components/Feedback";
import { Field } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

type Draft = { purpose: string; approvedAmount: string; approvedOn: string; notes: string };
const blank: Draft = { purpose: "", approvedAmount: "", approvedOn: "", notes: "" };
function GrantForm(props: {
  year: number;
  initial: Draft;
  submitLabel: string;
  pending: boolean;
  onSubmit: (input: GrantInput) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  // Edição e cadastro podem estar abertos juntos: ids próprios para cada formulário.
  const id = useId();
  const bind = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = grantSchema.safeParse({
      year: props.year,
      purpose: draft.purpose,
      approvedAmount: parseBRL(draft.approvedAmount),
      approvedOn: draft.approvedOn || null,
      notes: draft.notes,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(
        issue?.path[0] === "approvedAmount" && issue.code === "invalid_type"
          ? "Informe o valor aprovado (ex.: 3.000,00)."
          : (issue?.message ?? "Dados inválidos."),
      );
    }
    setError(null);
    props.onSubmit(parsed.data);
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <Field id={`${id}-purpose`} label="Finalidade" hint="Ex.: Acampamento e Congresso">
        <input {...bind("purpose")} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-amount`} label="Valor aprovado (R$)" hint="Ex.: 3.000,00">
          <input inputMode="decimal" className="text-right" {...bind("approvedAmount")} />
        </Field>
        <Field id={`${id}-date`} label="Aprovada em">
          <input type="date" {...bind("approvedOn")} />
        </Field>
      </div>
      <Field id={`${id}-notes`} label="Observações">
        <textarea rows={2} {...bind("notes")} />
      </Field>
      {error && (
        <p role="alert" className="alert alert-error alert-soft">
          {error}
        </p>
      )}
      <div className="card-actions justify-end">
        {props.onCancel && (
          <button type="button" onClick={props.onCancel}>
            Cancelar
          </button>
        )}
        <button type="submit" disabled={props.pending}>
          {props.pending ? "Salvando…" : props.submitLabel}
        </button>
      </div>
    </form>
  );
}

export function GrantsPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/verbas" });
  const { year } = useOrgYear();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const grants = useGrants(orgId, year);
  // A verba custeia a atividade pelos lançamentos que levam as duas: o nome da atividade aparece em cada um.
  const activities = useActivities(orgId, year);
  const activityName = new Map((activities.data ?? []).map((a) => [a.id, a.title]));
  const onError = (e: Error) => setError(e.message);
  const act = useAction(setError);

  const create = useMutation({
    mutationFn: async (json: GrantInput) => {
      await ok(api.orgs[":orgId"].grants.$post({ param: { orgId }, json }));
    },
    onSuccess: () => {
      toast("Verba cadastrada.");
      setError(null);
    },
    onError,
  });
  const update = useMutation({
    mutationFn: async ({ id, json }: { id: string; json: GrantInput }) => {
      await ok(api.orgs[":orgId"].grants[":id"].$patch({ param: { orgId, id }, json }));
    },
    onSuccess: async () => {
      setEditing(null);
      toast("Verba salva.");
      setError(null);
    },
    onError,
  });

  return (
    <main>
      <PageHeader
        title="Verbas do Conselho"
        description="Cada verba aprovada pelo Conselho: quanto foi recebido, gasto, devolvido e quanto ainda sobra."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-label={`Verbas de ${year}`} className="grid content-start gap-4">
          {grants.isPending && <Loading />}
          {grants.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {grants.error.message}
            </p>
          )}
          {error && (
            <p role="alert" className="alert alert-error alert-soft">
              {error}
            </p>
          )}
          {grants.data?.length === 0 && (
            <EmptyState icon={PiggyBank}>
              <p>Nenhuma verba cadastrada em {year}. Quando o Conselho aprovar uma verba, cadastre-a ao lado.</p>
            </EmptyState>
          )}

          {grants.data && grants.data.length > 0 && (
            <ul className="grid gap-4">
              {grants.data.map((g) => (
                <li key={g.id} className="card card-border bg-base-100">
                  <div className="card-body gap-3">
                    {editing === g.id ? (
                      <>
                        <h2 className="card-title mt-0">Editar verba</h2>
                        <GrantForm
                          year={year}
                          initial={{
                            purpose: g.purpose,
                            approvedAmount: formatAmount(g.approvedAmount),
                            approvedOn: g.approvedOn ?? "",
                            notes: g.notes ?? "",
                          }}
                          submitLabel="Salvar verba"
                          pending={update.isPending}
                          onSubmit={(json) => update.mutate({ id: g.id, json })}
                          onCancel={() => setEditing(null)}
                        />
                      </>
                    ) : (
                      <>
                        <div>
                          <h2 className="card-title mt-0">{g.purpose}</h2>
                          <p className="text-sm text-base-content/70">
                            Aprovada{g.approvedOn ? ` em ${formatDate(g.approvedOn)}` : ""}:{" "}
                            {formatBRL(g.execution.approved)}
                            {g.notes ? ` · ${g.notes}` : ""}
                          </p>
                        </div>
                        <div className="grid gap-1">
                          <progress
                            className={`progress w-full ${g.execution.spent > g.execution.received ? "progress-error" : "progress-primary"}`}
                            value={Math.min(g.execution.spent, g.execution.received)}
                            max={Math.max(g.execution.received, 1)}
                            aria-label={`Gasto da verba ${g.purpose}`}
                          />
                          <p className="text-sm">
                            Gasto {formatBRL(g.execution.spent)} de {formatBRL(g.execution.received)} recebidos.
                          </p>
                        </div>
                        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
                          {[
                            ["Recebido", g.execution.received],
                            ["A receber", g.execution.toReceive],
                            ["Gasto", g.execution.spent],
                            ["Devolvido", g.execution.returned],
                            ["Saldo da verba", g.execution.balance],
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-box bg-base-200 p-2">
                              <dt className="text-xs text-base-content/70">{label}</dt>
                              <dd
                                className={`font-semibold tabular-nums ${label === "Saldo da verba" && (value as number) < 0 ? "text-error" : ""}`}
                              >
                                {formatBRL(value as number)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                        {g.execution.balance < 0 && (
                          <p role="note" className="alert alert-error alert-soft text-sm">
                            Foi gasto mais do que o recebido: a diferença saiu do caixa da sociedade.
                          </p>
                        )}
                        {g.entries.length > 0 ? (
                          <details className="collapse collapse-arrow border border-base-300">
                            <summary className="collapse-title text-sm font-semibold">
                              Lançamentos ligados ({g.entries.length})
                            </summary>
                            <ul className="collapse-content text-sm">
                              {g.entries.map((t) => (
                                <li key={t.id} className="flex gap-3 border-b border-base-300 py-1 last:border-b-0">
                                  <span className="w-24 shrink-0 text-base-content/70">{formatDate(t.date)}</span>
                                  <span className="flex-1">
                                    {t.description}
                                    {t.activityId && activityName.get(t.activityId) && (
                                      <span className="badge badge-ghost badge-sm ml-2">
                                        {activityName.get(t.activityId)}
                                      </span>
                                    )}
                                  </span>
                                  <span className="tabular-nums">
                                    {t.direction === "in" ? "+" : "−"}
                                    {formatBRL(t.amount)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : (
                          <p className="text-sm text-base-content/70">
                            Nenhum lançamento ligado. No Caixa, escolha esta verba na coluna "Verba" do recebimento e
                            dos gastos.
                          </p>
                        )}
                        <div className="card-actions">
                          <button type="button" onClick={() => setEditing(g.id)}>
                            <Pencil aria-hidden className="size-4" /> Editar
                          </button>
                          <button
                            type="button"
                            className="btn-error btn-outline"
                            disabled={act.isPending}
                            onClick={() =>
                              act.run({
                                call: () => api.orgs[":orgId"].grants[":id"].$delete({ param: { orgId, id: g.id } }),
                                ok: "Verba excluída. Os lançamentos continuam no Caixa.",
                                confirm: {
                                  message: `Excluir a verba "${g.purpose}"? Os lançamentos continuam no Caixa, sem a ligação.`,
                                  confirmLabel: "Excluir verba",
                                  danger: true,
                                },
                              })
                            }
                          >
                            <Trash2 aria-hidden className="size-4" /> Excluir
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="new-grant" className="card card-border self-start bg-base-100">
          <div className="card-body gap-3">
            <h2 id="new-grant" className="card-title mt-0">
              Nova verba ({year})
            </h2>
            <GrantForm
              key={`${year}-${grants.data?.length ?? 0}`}
              year={year}
              initial={blank}
              submitLabel="Cadastrar verba"
              pending={create.isPending}
              onSubmit={(json) => create.mutate(json)}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
