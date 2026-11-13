import {
  activitySchema,
  attendanceRoleLabels,
  attendanceRoles,
  fold,
  formatBRL,
  membershipTypeLabels,
  today,
  type ActivityInput,
  type AttendanceRole,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "../components/Feedback";
import { formatDate } from "./people";

type FormState = { title: string; startDate: string; endDate: string; location: string; emphasis: string; partners: string; description: string; recurring: boolean };
const emptyForm: FormState = { title: "", startDate: today(), endDate: "", location: "", emphasis: "", partners: "", description: "", recurring: false };
const formClass = "grid max-w-xl gap-1 [&>button]:mt-4 [&>button]:justify-self-start";

function toInput(f: FormState): unknown {
  return { ...f, endDate: f.endDate || null };
}

function ActivityFields({ form, setForm }: { form: FormState; setForm: (f: FormState) => void }) {
  const bind = (key: Exclude<keyof FormState, "recurring">) => ({
    id: `activity-${key}`,
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  return (
    <>
      <label htmlFor="activity-title">Nome</label>
      <input {...bind("title")} placeholder="Ex.: 1ª Plenária e churrasco" />
      <div className="flex flex-wrap gap-3">
        <div className="grid gap-1">
          <label htmlFor="activity-startDate">Data</label>
          <input {...bind("startDate")} type="date" />
        </div>
        <div className="grid gap-1">
          <label htmlFor="activity-endDate">Até (se durar mais de um dia)</label>
          <input {...bind("endDate")} type="date" />
        </div>
      </div>
      <label htmlFor="activity-location">Local</label>
      <input {...bind("location")} />
      <label htmlFor="activity-emphasis">Ênfase / tema</label>
      <input {...bind("emphasis")} placeholder="Ex.: Vocação" />
      <label htmlFor="activity-partners">Em conjunto com</label>
      <input {...bind("partners")} placeholder="Ex.: UPA, Federação" />
      <label className="mt-2 flex items-center gap-2 font-normal">
        <input type="checkbox" checked={form.recurring} onChange={(e) => setForm({ ...form, recurring: e.target.checked })} />
        Atividade recorrente (ex.: EBD semanal, pequenos grupos)
      </label>
      <label htmlFor="activity-description">O que aconteceu</label>
      <textarea {...bind("description")} rows={6} className="rounded border border-zinc-300 px-2 py-1" placeholder="Resumo para o relatório: quem conduziu, o que foi abordado, destaques." />
    </>
  );
}

function useValidated(form: FormState) {
  const [errors, setErrors] = useState<string[]>([]);
  const validate = (): ActivityInput | null => {
    const parsed = activitySchema.safeParse(toInput(form));
    setErrors(parsed.success ? [] : parsed.error.issues.map((i) => i.message));
    return parsed.success ? parsed.data : null;
  };
  return { errors, validate };
}

function Errors({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <ul role="alert" className="mt-2 list-disc pl-5">
      {messages.map((m) => <li key={m}>{m}</li>)}
    </ul>
  );
}

export function NewActivityPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/activities/new" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyForm);
  const { errors, validate } = useValidated(form);

  const create = useMutation({
    mutationFn: async (json: ActivityInput) => {
      const res = await api.orgs[":orgId"].activities.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: async (row) => {
      await queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "activities"] });
      navigate({ to: "/orgs/$orgId/activities/$activityId", params: { orgId, activityId: row.id } });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = validate();
    if (input) create.mutate(input);
  }

  return (
    <main>
      <p><Link to="/orgs/$orgId/activities" params={{ orgId }}>← Atividades</Link></p>
      <h1>Nova atividade</h1>
      <form onSubmit={submit} className={formClass}>
        <ActivityFields form={form} setForm={setForm} />
        <button type="submit" disabled={create.isPending}>{create.isPending ? "Salvando…" : "Cadastrar"}</button>
        <Errors messages={errors} />
        {create.isError && <p role="alert">{create.error.message}</p>}
      </form>
    </main>
  );
}

export function ActivityPage() {
  const { confirm: ask } = useFeedback();
  const { orgId, activityId } = useParams({ from: "/authed/orgs/$orgId/activities/$activityId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const queryKey = ["orgs", orgId, "activity", activityId];
  const [form, setForm] = useState(emptyForm);
  const { errors, validate } = useValidated(form);

  const activity = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].activities[":id"].$get({ param: { orgId, id: activityId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  useEffect(() => {
    const a = activity.data;
    if (!a) return;
    setForm({
      title: a.title,
      startDate: a.startDate,
      endDate: a.endDate ?? "",
      location: a.location ?? "",
      emphasis: a.emphasis ?? "",
      partners: a.partners ?? "",
      description: a.description ?? "",
      recurring: a.recurring,
    });
  }, [activity.data]);

  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "activities"] })]);

  const save = useMutation({
    mutationFn: async (json: ActivityInput) => {
      const res = await api.orgs[":orgId"].activities[":id"].$patch({ param: { orgId, id: activityId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async () => {
      const res = await api.orgs[":orgId"].activities[":id"].$delete({ param: { orgId, id: activityId } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "activities"] });
      navigate({ to: "/orgs/$orgId/activities", params: { orgId } });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = validate();
    if (input) save.mutate(input);
  }

  if (activity.isPending) return <main><p>Carregando…</p></main>;
  if (activity.isError) return <main><p role="alert">{activity.error.message}</p></main>;
  const a = activity.data;

  return (
    <main className="min-w-0">
      <p><Link to="/orgs/$orgId/activities" params={{ orgId }}>← Atividades</Link></p>
      <h1>{a.title}</h1>

      <form onSubmit={submit} className={formClass}>
        <ActivityFields form={form} setForm={setForm} />
        <button type="submit" disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar"}</button>
        <Errors messages={errors} />
        {save.isError && <p role="alert">{save.error.message}</p>}
        {save.isSuccess && <p role="status">Atividade salva.</p>}
      </form>

      <Attendance orgId={orgId} activityId={activityId} attendees={a.attendees} guestsCount={a.guestsCount} onSaved={refresh} />

      <section aria-labelledby="money-title" className="max-w-2xl">
        <h2 id="money-title">Entradas e gastos</h2>
        {a.transactions.length === 0 ? (
          <p className="text-sm text-zinc-600">Nenhum lançamento ligado. No Caixa, escolha esta atividade na coluna "Atividade" dos lançamentos dela.</p>
        ) : (
          <>
            <ul className="text-sm">
              {a.transactions.map((t) => (
                <li key={t.id} className="flex gap-3 border-b border-zinc-200 py-1">
                  <span className="w-24 shrink-0 text-zinc-600">{formatDate(t.date)}</span>
                  <span className="flex-1">{t.description}</span>
                  <span className={`tabular-nums ${t.direction === "in" ? "text-green-700" : ""}`}>
                    {t.direction === "in" ? "+" : "−"}
                    {formatBRL(t.amount)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm">
              Entradas {formatBRL(a.totals.income)} · Gastos {formatBRL(a.totals.expense)} · <strong>Resultado {formatBRL(a.totals.result)}</strong>
            </p>
            {a.funding.expenses > 0 && (
              <div className="mt-3 rounded border border-zinc-200 p-3 text-sm">
                <h3 className="font-semibold">De onde veio o dinheiro dos gastos ({formatBRL(a.funding.expenses)})</h3>
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                  <dt>Pago com verba do Conselho</dt>
                  <dd className="text-right tabular-nums">{formatBRL(a.funding.paidByGrant)}</dd>
                  <dt>Pago com inscrições e outras entradas da atividade</dt>
                  <dd className="text-right tabular-nums">{formatBRL(a.funding.paidByOwnIncome)}</dd>
                  <dt className={a.funding.paidBySocietyCash > 0 ? "font-semibold text-red-700" : ""}>Saiu do caixa da sociedade</dt>
                  <dd className={`text-right tabular-nums ${a.funding.paidBySocietyCash > 0 ? "font-semibold text-red-700" : ""}`}>{formatBRL(a.funding.paidBySocietyCash)}</dd>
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
                  <dt className="border-t border-zinc-200 pt-1 font-semibold">Resultado da atividade</dt>
                  <dd className="border-t border-zinc-200 pt-1 text-right font-semibold tabular-nums">{formatBRL(a.totals.result)}</dd>
                </dl>
                {a.funding.grantLeftover > 0 && (
                  <p className="mt-2 text-xs text-zinc-600">O saldo da verba pertence à verba: veja em Verbas se ele ainda será usado ou devolvido ao Conselho.</p>
                )}
                {a.funding.grantLeftover < 0 && (
                  <p className="mt-2 text-xs text-zinc-600">
                    {formatBRL(-a.funding.grantLeftover)} pagos com verba foram recebidos em lançamento que não está ligado a esta atividade, por isso o
                    resultado acima fica menor que a soma das sobras.
                  </p>
                )}
                <p className="mt-2 text-xs text-zinc-600">
                  Gastos ligados a uma verba contam como pagos por ela. Um gasto pago em parte pela verba pode ser dividido no Caixa (botão "Dividir").
                </p>
              </div>
            )}
          </>
        )}
      </section>

      <button
        type="button"
        className="mt-8"
        disabled={remove.isPending}
        onClick={() => void ask({ message: `Excluir "${a.title}"? A presença é apagada e os lançamentos continuam no Caixa, sem a ligação.`, confirmLabel: "Excluir atividade", danger: true }).then((ok) => ok && remove.mutate())}
      >
        Excluir atividade
      </button>
      {remove.isError && <p role="alert">{remove.error.message}</p>}
    </main>
  );
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

type Attendee = { personId: string; role: AttendanceRole; fullName: string; membershipType: "active" | "cooperating" | null };

function Attendance(props: { orgId: string; activityId: string; attendees: Attendee[]; guestsCount: number; onSaved: () => Promise<unknown> }) {
  const { orgId, activityId, onSaved } = props;
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(() => new Map(props.attendees.map((a) => [a.personId, a.role])));
  const [guests, setGuests] = useState(String(props.guestsCount));
  const [filter, setFilter] = useState("");
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const people = useQuery({
    queryKey: ["orgs", orgId, "people"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].people.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const guestsCount = Number(guests || "0");
      if (!Number.isInteger(guestsCount) || guestsCount < 0) throw new Error("Informe um número inteiro de outros participantes.");
      const res = await api.orgs[":orgId"].activities[":id"].attendance.$put({
        param: { orgId, id: activityId },
        json: { attendees: [...selected].map(([personId, role]) => ({ personId, role })), guestsCount },
      });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: async () => {
      setMessage({ kind: "ok", text: "Presença salva." });
      await onSaved();
    },
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  // Visitante sem cadastro: cria como não sócio e já marca presença (a presença ainda precisa ser salva).
  const addPerson = useMutation({
    mutationFn: async (fullName: string) => {
      const res = await api.orgs[":orgId"].people.$post({ param: { orgId }, json: { fullName } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: async (person) => {
      setSelected(new Map(selected).set(person.id, "participant"));
      setNewName("");
      await queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"] });
    },
    onError: (e: Error) => setMessage({ kind: "error", text: e.message }),
  });

  const toggle = (id: string, on: boolean) => {
    const next = new Map(selected);
    if (on) next.set(id, "participant");
    else next.delete(id);
    setSelected(next);
  };

  const visible = (people.data ?? []).filter((p) => !filter || fold(p.fullName).includes(fold(filter)) || selected.has(p.id));
  const memberCount = (people.data ?? []).filter((p) => selected.has(p.id) && p.currentMembership).length;
  const total = selected.size + Number(guests || "0");

  return (
    <section aria-labelledby="attendance-title" className="max-w-2xl">
      <h2 id="attendance-title">Quem participou</h2>
      <p className="text-sm">
        <strong>{total}</strong> {plural(total, "pessoa", "pessoas")}: {memberCount} {plural(memberCount, "sócio", "sócios")},{" "}
        {selected.size - memberCount} {plural(selected.size - memberCount, "não sócio cadastrado", "não sócios cadastrados")} e {Number(guests || "0")} sem cadastro.
      </p>

      <label htmlFor="attendance-filter" className="mt-3 block">Procurar pessoa</label>
      <input id="attendance-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Digite parte do nome" className="w-full max-w-sm" />

      <ul className="mt-2 max-h-80 overflow-y-auto rounded border border-zinc-200">
        {visible.map((p) => {
          const checked = selected.has(p.id);
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-2 py-1">
              <label className="mt-0 flex flex-1 items-center gap-2 font-normal">
                <input type="checkbox" checked={checked} onChange={(e) => toggle(p.id, e.target.checked)} />
                {p.fullName}
                <span className="text-xs text-zinc-500">{p.currentMembership ? membershipTypeLabels[p.currentMembership.type] : "não sócio"}</span>
              </label>
              {checked && (
                <select
                  aria-label={`Papel de ${p.fullName}`}
                  value={selected.get(p.id)}
                  onChange={(e) => setSelected(new Map(selected).set(p.id, e.target.value as AttendanceRole))}
                >
                  {attendanceRoles.map((r) => <option key={r} value={r}>{attendanceRoleLabels[r]}</option>)}
                </select>
              )}
            </li>
          );
        })}
        {visible.length === 0 && <li className="px-2 py-1 text-sm text-zinc-600">Ninguém encontrado.</li>}
      </ul>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor="attendance-new" className="mt-0">Visitante que não está no cadastro</label>
          <input id="attendance-new" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nome completo" />
        </div>
        <button type="button" disabled={addPerson.isPending || newName.trim().length < 3} onClick={() => addPerson.mutate(newName.trim())}>
          Cadastrar e marcar
        </button>
      </div>

      <div className="mt-3 grid max-w-xs gap-1">
        <label htmlFor="attendance-guests" className="mt-0">Outros participantes sem cadastro (quantidade)</label>
        <input id="attendance-guests" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value.replace(/\D/g, ""))} className="w-24" />
      </div>

      <button type="button" className="mt-4" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Salvando…" : "Salvar presença"}
      </button>
      {message && <p role={message.kind === "error" ? "alert" : "status"} className="mt-2">{message.text}</p>}
    </section>
  );
}
