import {
  type ActivityInput,
  type AttendanceRole,
  activitySchema,
  attendanceRoleLabels,
  attendanceRoles,
  fold,
  formatBRL,
  formatDate,
  type MembershipType,
  meetingDates,
  membershipTypeLabels,
  plural,
  today,
} from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { api, loadError, ok } from "../app/api";
import { usePeople } from "../app/queries";
import { useAction } from "../app/use-action";
import { useUnsavedWarning } from "../app/use-unsaved";
import { useValidated } from "../app/use-validated";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { useFeedback } from "../components/Feedback";
import { Field, FormErrors, fieldsetClass } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

type FormState = {
  title: string;
  startDate: string;
  endDate: string;
  startTime: string;
  location: string;
  emphasis: string;
  partners: string;
  description: string;
  recurring: boolean;
};
const emptyForm: FormState = {
  title: "",
  startDate: today(),
  endDate: "",
  startTime: "",
  location: "",
  emphasis: "",
  partners: "",
  description: "",
  recurring: false,
};

function toInput(f: FormState): unknown {
  return { ...f, endDate: f.endDate || null, startTime: f.startTime || null };
}

function ActivityFields({ form, setForm }: { form: FormState; setForm: (f: FormState) => void }) {
  const bind = (key: Exclude<keyof FormState, "recurring">) => ({
    id: `activity-${key}`,
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  return (
    <>
      <Field id="activity-title" label="Nome" hint="Ex.: 1ª Plenária e churrasco" className="md:col-span-2">
        <input {...bind("title")} />
      </Field>
      <Field
        id="activity-startDate"
        label={form.recurring ? "Primeiro encontro" : "Data"}
        hint={form.recurring ? "Repete toda semana neste dia da semana." : undefined}
      >
        <input {...bind("startDate")} type="date" />
      </Field>
      <Field
        id="activity-endDate"
        label={form.recurring ? "Último encontro" : "Até"}
        hint={form.recurring ? "Em branco: até o fim do ano." : "Só se durar mais de um dia."}
      >
        <input {...bind("endDate")} type="date" />
      </Field>
      <Field id="activity-startTime" label="Horário" hint="Opcional. Ex.: 19:30">
        <input {...bind("startTime")} type="time" />
      </Field>
      <Field id="activity-location" label="Local">
        <input {...bind("location")} />
      </Field>
      <Field id="activity-emphasis" label="Ênfase / tema" hint="Ex.: Vocação">
        <input {...bind("emphasis")} />
      </Field>
      <Field id="activity-partners" label="Em conjunto com" hint="Ex.: UPA, Federação">
        <input {...bind("partners")} />
      </Field>
      <label className="mt-0 flex items-center gap-2 self-center font-normal">
        <input
          type="checkbox"
          checked={form.recurring}
          onChange={(e) => setForm({ ...form, recurring: e.target.checked })}
        />
        Atividade recorrente: toda semana (ex.: culto jovem, EBD, pequenos grupos)
      </label>
      <Field
        id="activity-description"
        label="O que aconteceu"
        hint="Resumo para o relatório: quem conduziu, o que foi abordado, destaques."
        className="md:col-span-2"
      >
        <textarea {...bind("description")} rows={6} />
      </Field>
    </>
  );
}

export function NewActivityPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/atividades/nova" });
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const { errors, validate } = useValidated(activitySchema, () => toInput(form));

  const create = useMutation({
    mutationFn: async (json: ActivityInput) => {
      return ok(api.orgs[":orgId"].activities.$post({ param: { orgId }, json }));
    },
    onSuccess: async (row) => {
      toast("Atividade cadastrada. Agora dá para marcar a presença e ver os gastos dela.");
      navigate({ to: "/sociedades/$orgId/atividades/$activityId", params: { orgId, activityId: row.id } });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = validate();
    if (input) create.mutate(input);
  }

  return (
    <main>
      <Breadcrumbs
        parent={
          <Link to="/sociedades/$orgId/atividades" params={{ orgId }}>
            Atividades
          </Link>
        }
        current="Nova atividade"
      />
      <PageHeader
        title="Nova atividade"
        description="Uma programação do calendário da sociedade. Depois de cadastrar, dá para marcar quem participou."
      />
      <form onSubmit={submit} className="card card-border max-w-4xl bg-base-100">
        <div className="card-body gap-4">
          <fieldset className={fieldsetClass}>
            <legend className="fieldset-legend text-base">Dados da atividade</legend>
            <ActivityFields form={form} setForm={setForm} />
          </fieldset>
          <FormErrors messages={errors} />
          {create.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {create.error.message}
            </p>
          )}
          <div className="card-actions justify-end">
            <button type="submit" disabled={create.isPending}>
              {create.isPending ? "Salvando…" : "Cadastrar atividade"}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}

export function ActivityPage() {
  const { confirm: ask, toast } = useFeedback();
  const { orgId, activityId } = useParams({ from: "/authed/sociedades/$orgId/atividades/$activityId" });
  const navigate = useNavigate();
  const queryKey = ["orgs", orgId, "activity", activityId];
  const [form, setForm] = useState(emptyForm);
  const { errors, validate } = useValidated(activitySchema, () => toInput(form));

  const activity = useQuery({
    queryKey,
    queryFn: async () => {
      return ok(api.orgs[":orgId"].activities[":id"].$get({ param: { orgId, id: activityId } }));
    },
  });

  const saved = useMemo(() => {
    const a = activity.data;
    if (!a) return null;
    return {
      title: a.title,
      startDate: a.startDate,
      endDate: a.endDate ?? "",
      startTime: a.startTime ?? "",
      location: a.location ?? "",
      emphasis: a.emphasis ?? "",
      partners: a.partners ?? "",
      description: a.description ?? "",
      recurring: a.recurring,
    };
  }, [activity.data]);
  useEffect(() => {
    if (saved) setForm(saved);
  }, [saved]);

  const save = useMutation({
    mutationFn: async (json: ActivityInput) => {
      await ok(api.orgs[":orgId"].activities[":id"].$patch({ param: { orgId, id: activityId }, json }));
    },
    onSuccess: () => {
      toast("Atividade salva.");
    },
  });
  const remove = useMutation({
    mutationFn: async () => {
      await ok(api.orgs[":orgId"].activities[":id"].$delete({ param: { orgId, id: activityId } }));
    },
    onSuccess: async () => {
      toast("Atividade excluída.");
      navigate({ to: "/sociedades/$orgId/atividades", params: { orgId } });
    },
  });

  useUnsavedWarning(
    !!saved && !remove.isPending && !remove.isSuccess && JSON.stringify(form) !== JSON.stringify(saved),
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = validate();
    if (input) save.mutate(input);
  }

  if (activity.isPending)
    return (
      <main>
        <Loading />
      </main>
    );
  if (activity.isError)
    return (
      <main>
        <p role="alert" className="alert alert-error alert-soft">
          {loadError(
            activity.error,
            "Atividade não encontrada. Confira o endereço ou volte para a lista de Atividades.",
          )}
        </p>
      </main>
    );
  const a = activity.data;

  return (
    <main>
      <Breadcrumbs
        parent={
          <Link to="/sociedades/$orgId/atividades" params={{ orgId }}>
            Atividades
          </Link>
        }
        current={a.title}
      />
      <PageHeader
        title={a.title}
        description="Os dados da atividade para o calendário e o relatório anual, quem participou e o dinheiro ligado a ela."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={submit} className="card card-border self-start bg-base-100 lg:col-span-2">
          <div className="card-body gap-4">
            <fieldset className={fieldsetClass}>
              <legend className="fieldset-legend text-base">Dados da atividade</legend>
              <ActivityFields form={form} setForm={setForm} />
            </fieldset>
            <FormErrors messages={errors} />
            {save.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {save.error.message}
              </p>
            )}
            {remove.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {remove.error.message}
              </p>
            )}
            <div className="card-actions justify-between">
              <button
                type="button"
                className="btn-error btn-outline"
                disabled={remove.isPending}
                onClick={() =>
                  void ask({
                    message: `Excluir "${a.title}"? A presença é apagada e os lançamentos continuam no Caixa, sem a ligação.`,
                    confirmLabel: "Excluir atividade",
                    danger: true,
                  }).then((ok) => ok && remove.mutate())
                }
              >
                <Trash2 aria-hidden className="size-4" /> Excluir atividade
              </button>
              <button type="submit" disabled={save.isPending}>
                {save.isPending ? "Salvando…" : "Salvar atividade"}
              </button>
            </div>
          </div>
        </form>

        <div className="grid content-start gap-6">
          {a.recurring && <Meetings orgId={orgId} activity={a} />}
          <Attendance
            orgId={orgId}
            activityId={activityId}
            attendees={a.attendees}
            memberTypes={a.memberTypes}
            guestsCount={a.guestsCount}
          />

          <section aria-labelledby="money-title" className="card card-border bg-base-100">
            <div className="card-body gap-2">
              <h2 id="money-title" className="card-title mt-0">
                Entradas e gastos
              </h2>
              {a.entries.length === 0 ? (
                <p className="text-sm text-base-content/70">
                  Nenhum lançamento ligado. Use o botão abaixo, ou, no Caixa, escolha esta atividade na coluna
                  "Atividade" dos lançamentos dela.
                </p>
              ) : (
                <>
                  <ul className="text-sm">
                    {a.entries.map((t) => (
                      <li key={t.id} className="flex gap-3 border-b border-base-300 py-1">
                        <span className="w-24 shrink-0 text-base-content/70">{formatDate(t.date)}</span>
                        <span className="flex-1">{t.description}</span>
                        <span className={`tabular-nums ${t.direction === "in" ? "text-success" : ""}`}>
                          {t.direction === "in" ? "+" : "−"}
                          {formatBRL(t.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm">
                    Entradas {formatBRL(a.totals.income)} · Gastos {formatBRL(a.totals.expense)} ·{" "}
                    <strong>Resultado {formatBRL(a.totals.result)}</strong>
                  </p>
                  {a.funding.expenses > 0 && (
                    <div className="mt-3 rounded-box border border-base-300 p-3 text-sm">
                      <h3 className="font-semibold">
                        De onde veio o dinheiro dos gastos ({formatBRL(a.funding.expenses)})
                      </h3>
                      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                        <dt>Pago com verba do Conselho</dt>
                        <dd className="text-right tabular-nums">{formatBRL(a.funding.paidByGrant)}</dd>
                        <dt>Pago com inscrições e outras entradas da atividade</dt>
                        <dd className="text-right tabular-nums">{formatBRL(a.funding.paidByOwnIncome)}</dd>
                        <dt className={a.funding.paidBySocietyCash > 0 ? "font-semibold text-error" : ""}>
                          Saiu do caixa da sociedade
                        </dt>
                        <dd
                          className={`text-right tabular-nums ${a.funding.paidBySocietyCash > 0 ? "font-semibold text-error" : ""}`}
                        >
                          {formatBRL(a.funding.paidBySocietyCash)}
                        </dd>
                      </dl>

                      <h3 className="mt-3 font-semibold">O que sobrou</h3>
                      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                        <dt>Das inscrições e outras entradas da atividade</dt>
                        <dd className="text-right tabular-nums">{formatBRL(a.funding.ownLeftover)}</dd>
                        {a.funding.grantLeftover > 0 && (
                          <>
                            <dt>Da verba (recebida e ainda não gasta)</dt>
                            <dd className="text-right tabular-nums">{formatBRL(a.funding.grantLeftover)}</dd>
                          </>
                        )}
                        {a.funding.paidBySocietyCash > 0 && (
                          <>
                            <dt>Menos o que saiu do caixa da sociedade</dt>
                            <dd className="text-right tabular-nums">−{formatBRL(a.funding.paidBySocietyCash)}</dd>
                          </>
                        )}
                        <dt className="border-t border-base-300 pt-1 font-semibold">Resultado da atividade</dt>
                        <dd className="border-t border-base-300 pt-1 text-right font-semibold tabular-nums">
                          {formatBRL(a.totals.result)}
                        </dd>
                      </dl>
                      {a.funding.grantLeftover > 0 && (
                        <p className="mt-2 text-xs text-base-content/70">
                          O saldo da verba pertence à verba: veja em Verbas se ele ainda será usado ou devolvido ao
                          Conselho.
                        </p>
                      )}
                      {a.funding.grantLeftover < 0 && (
                        <p className="mt-2 text-xs text-base-content/70">
                          {formatBRL(-a.funding.grantLeftover)} pagos com verba foram recebidos em lançamento que não
                          está ligado a esta atividade, por isso o resultado acima fica menor que a soma das sobras.
                        </p>
                      )}
                      <p className="mt-2 text-xs text-base-content/70">
                        Gastos ligados a uma verba contam como pagos por ela. Um gasto pago em parte pela verba pode ser
                        dividido no Caixa (menu "Ações" › "Dividir em duas partes").
                      </p>
                    </div>
                  )}
                </>
              )}
              <div className="card-actions mt-2">
                <Link
                  to="/sociedades/$orgId/caixa/lancamento-rapido"
                  params={{ orgId }}
                  search={{ atividade: activityId }}
                  className="btn btn-sm"
                >
                  <Plus aria-hidden className="size-4" /> Lançar gasto ou entrada desta atividade
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

type Attendee = {
  personId: string;
  role: AttendanceRole;
  fullName: string;
  membershipType: "active" | "cooperating" | null;
};

// memberTypes: Rol de sócios no dia da atividade, o mesmo que o relatório usa.
// Recorrente: quantos estavam presentes em cada encontro que já aconteceu (a contagem da secretaria).
function Meetings({
  orgId,
  activity,
}: {
  orgId: string;
  activity: {
    id: string;
    startDate: string;
    endDate: string | null;
    recurring: boolean;
    meetings: { date: string; attendees: number }[];
  };
}) {
  const act = useAction();
  const dates = meetingDates(activity, today()).reverse();
  const saved = new Map(activity.meetings.map((m) => [m.date, String(m.attendees)]));
  const [counts, setCounts] = useState<Map<string, string>>(saved);
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega só quando a lista salva muda.
  useEffect(() => setCounts(saved), [activity.meetings]);
  const filled = [...counts].filter(([, v]) => v.trim() !== "");
  const average = filled.length ? Math.round(filled.reduce((s, [, v]) => s + Number(v), 0) / filled.length) : null;

  return (
    <section aria-labelledby="meetings-title" className="card card-border bg-base-100">
      <div className="card-body gap-2">
        <h2 id="meetings-title" className="card-title mt-0">
          Encontros
        </h2>
        <p className="text-sm text-base-content/70">
          Quantos estavam presentes em cada encontro. Deixe em branco o que não foi contado.
          {average !== null && ` Média: ${average} em ${plural(filled.length, "encontro", "encontros")}.`}
        </p>
        {dates.length === 0 ? (
          <p className="text-sm">O primeiro encontro ainda não aconteceu.</p>
        ) : (
          <ul className="grid max-h-80 gap-1 overflow-y-auto">
            {dates.map((d) => (
              <li key={d} className="flex items-center justify-between gap-2">
                <label htmlFor={`meeting-${d}`} className="mt-0 font-normal">
                  {formatDate(d)}
                </label>
                <input
                  id={`meeting-${d}`}
                  inputMode="numeric"
                  className="input-sm w-20 text-right"
                  value={counts.get(d) ?? ""}
                  onChange={(e) => setCounts(new Map(counts).set(d, e.target.value.replace(/\D/g, "")))}
                />
              </li>
            ))}
          </ul>
        )}
        <div className="card-actions justify-end">
          <button
            type="button"
            disabled={act.isPending || dates.length === 0}
            onClick={() =>
              act.run({
                ok: "Encontros salvos",
                call: () =>
                  api.orgs[":orgId"].activities[":id"].meetings.$put({
                    param: { orgId, id: activity.id },
                    json: { meetings: filled.map(([date, v]) => ({ date, attendees: Number(v) })) },
                  }),
              })
            }
          >
            Salvar encontros
          </button>
        </div>
      </div>
    </section>
  );
}

function Attendance(props: {
  orgId: string;
  activityId: string;
  attendees: Attendee[];
  memberTypes: Partial<Record<string, MembershipType>>;
  guestsCount: number;
}) {
  const { orgId, activityId } = props;
  const { toast } = useFeedback();
  const [selected, setSelected] = useState(() => new Map(props.attendees.map((a) => [a.personId, a.role])));
  const [guests, setGuests] = useState(String(props.guestsCount));
  const [filter, setFilter] = useState("");
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const people = usePeople(orgId);

  const save = useMutation({
    mutationFn: async () => {
      const guestsCount = Number(guests || "0");
      if (!Number.isInteger(guestsCount) || guestsCount < 0)
        throw new Error("Informe um número inteiro de outros participantes.");
      await ok(
        api.orgs[":orgId"].activities[":id"].attendance.$put({
          param: { orgId, id: activityId },
          json: { attendees: [...selected].map(([personId, role]) => ({ personId, role })), guestsCount },
        }),
      );
    },
    onSuccess: async () => {
      setMessage(null);
      toast("Presença salva.");
    },
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  // Visitante sem cadastro: cria como não sócio e já marca presença (a presença ainda precisa ser salva).
  const addPerson = useMutation({
    mutationFn: async (fullName: string) => {
      return ok(api.orgs[":orgId"].people.$post({ param: { orgId }, json: { fullName } }));
    },
    onSuccess: async (person) => {
      setSelected(new Map(selected).set(person.id, "participant"));
      setNewName("");
      toast(
        `${person.fullName} entrou em Pessoas como não sócio, com presença marcada. Salve a presença para confirmar.`,
        "info",
      );
    },
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  const toggle = (id: string, on: boolean) => {
    const next = new Map(selected);
    if (on) next.set(id, "participant");
    else next.delete(id);
    setSelected(next);
  };

  const visible = (people.data ?? []).filter(
    (p) => !filter || fold(p.fullName).includes(fold(filter)) || selected.has(p.id),
  );
  const memberCount = (people.data ?? []).filter((p) => selected.has(p.id) && props.memberTypes[p.id]).length;
  const total = selected.size + Number(guests || "0");

  return (
    <section aria-labelledby="attendance-title" className="card card-border bg-base-100">
      <div className="card-body gap-3">
        <h2 id="attendance-title" className="card-title mt-0">
          Quem participou
        </h2>
        <p className="text-sm text-base-content/70">
          Doações feitas na atividade (sangue, alimentos, roupas…) ficam na ficha de cada pessoa, em "Doações", e entram
          na estatística do ano.
        </p>
        <p className="text-sm">
          <strong>{total}</strong> {total === 1 ? "pessoa" : "pessoas"}: {plural(memberCount, "sócio", "sócios")},{" "}
          {plural(selected.size - memberCount, "não sócio cadastrado", "não sócios cadastrados")} e{" "}
          {Number(guests || "0")} sem cadastro.
        </p>

        <Field id="attendance-filter" label="Procurar pessoa" hint="Digite parte do nome.">
          <input value={filter} onChange={(e) => setFilter(e.target.value)} />
        </Field>

        <ul className="max-h-80 overflow-y-auto rounded-box border border-base-300">
          {visible.map((p) => {
            const checked = selected.has(p.id);
            return (
              <li
                key={p.id}
                className="flex flex-wrap items-center gap-2 border-b border-base-300 px-2 py-1 last:border-b-0"
              >
                <label className="mt-0 flex flex-1 items-center gap-2 font-normal">
                  <input type="checkbox" checked={checked} onChange={(e) => toggle(p.id, e.target.checked)} />
                  {p.fullName}
                  <span className="text-xs text-base-content/70">
                    {props.memberTypes[p.id] ? membershipTypeLabels[props.memberTypes[p.id]!] : "não sócio"}
                  </span>
                </label>
                {checked && (
                  <select
                    className="select-sm w-auto"
                    aria-label={`Papel de ${p.fullName}`}
                    value={selected.get(p.id)}
                    onChange={(e) => setSelected(new Map(selected).set(p.id, e.target.value as AttendanceRole))}
                  >
                    {attendanceRoles.map((r) => (
                      <option key={r} value={r}>
                        {attendanceRoleLabels[r]}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            );
          })}
          {visible.length === 0 && <li className="px-2 py-1 text-sm text-base-content/70">Ninguém encontrado.</li>}
        </ul>

        <div className="flex flex-wrap items-end gap-2">
          <Field
            id="attendance-new"
            label="Visitante que não está no cadastro"
            hint="Fica em Pessoas como não sócio. Para quem veio só desta vez, basta contar em “Outros participantes sem cadastro”."
            className="min-w-0 flex-1 basis-48"
          >
            <input value={newName} onChange={(e) => setNewName(e.target.value)} />
          </Field>
          <button
            type="button"
            disabled={addPerson.isPending || newName.trim().length < 3}
            onClick={() => addPerson.mutate(newName.trim())}
          >
            <Plus aria-hidden className="size-4" /> Cadastrar e marcar
          </button>
        </div>

        <Field id="attendance-guests" label="Outros participantes sem cadastro (quantidade)">
          <input
            inputMode="numeric"
            value={guests}
            onChange={(e) => setGuests(e.target.value.replace(/\D/g, ""))}
            className="w-24"
          />
        </Field>

        {message && (
          <p
            role={message.kind === "error" ? "alert" : "status"}
            className={`alert alert-soft ${message.kind === "error" ? "alert-error" : "alert-success"}`}
          >
            {message.text}
          </p>
        )}
        <div className="card-actions justify-end">
          <button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Salvando…" : "Salvar presença"}
          </button>
        </div>
      </div>
    </section>
  );
}
