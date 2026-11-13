import {
  formatBRL,
  parseBRL,
  isTransfer,
  runningBalances,
  summarize,
  today,
  transactionCategories,
  splitSchema,
  transactionSchema,
  transferSchema,
  type TransactionCategory,
  type TransactionInput,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { Fragment, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "../components/Feedback";
import { useOrgYear } from "../org-year";
import { AttachmentsCell } from "../components/AttachmentsCell";
import { EditableCell } from "../components/EditableCell";
import { formatDate } from "./people";

const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
// Transferências têm rota própria (duas pernas): ficam fora das listas de categoria.
const categoryOptions = Object.entries(transactionCategories).filter(([value]) => !isTransfer(value)).map(([value, c]) => ({
  value,
  label: `${c.direction === "in" ? "Entrada" : "Saída"}: ${c.label}`,
}));
// Mensalidade nova vai pela tela Mensalidades (precisa dos meses); aqui só aparece nas linhas já existentes.
const newRowCategoryOptions = categoryOptions.filter((o) => o.value !== "monthly_fee");
const toText = (cents: number) => formatBRL(cents).replace(/R\$\s?/, "");

const cellClass = "border-b border-zinc-200 p-0 align-middle";
const headClass = "border-b border-zinc-300 px-2 py-2 text-left text-sm font-semibold";

type Draft = { date: string; description: string; category: TransactionCategory; amount: string; accountId: string; personId: string; activityId: string; grantId: string; thirdParty: boolean };

export function CashPage() {
  const { confirm: ask } = useFeedback();
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/cash" });
  const queryClient = useQueryClient();
  const currentYear = new Date().getFullYear();
  const { year } = useOrgYear();
  const [month, setMonth] = useState(new Date().getMonth()); // 0-11, ou -1 para o ano todo
  const queryKey = ["orgs", orgId, "transactions", year];

  const book = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].transactions.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const accounts = useQuery({
    queryKey: ["orgs", orgId, "accounts"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].accounts.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const grants = useQuery({
    queryKey: ["orgs", orgId, "grants", year],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].grants.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const activities = useQuery({
    queryKey: ["orgs", orgId, "activities", year],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].activities.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const people = useQuery({
    queryKey: ["orgs", orgId, "people"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].people.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const [error, setError] = useState<string | null>(null);
  const [splitting, setSplitting] = useState<string | null>(null);
  const onError = (e: Error) => setError(e.message);
  const closings = useQuery({
    queryKey: ["orgs", orgId, "closings", year],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].closings.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const closedMonths = new Map((closings.data ?? []).map((c) => [c.month, c]));

  const setClosed = useMutation({
    mutationFn: async (close: boolean) => {
      const m = month + 1;
      const res = close
        ? await api.orgs[":orgId"].closings.$post({ param: { orgId }, json: { year, month: m } })
        : await api.orgs[":orgId"].closings[":year"][":month"].$delete({ param: { orgId, year: String(year), month: String(m) } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "closings", year] }),
    onError: (e: Error) => setError(e.message),
  });

  const refresh = () => {
    setError(null);
    return queryClient.invalidateQueries({ queryKey });
  };

  const update = useMutation({
    mutationFn: async ({ id, json }: { id: string; json: Partial<TransactionInput> }) => {
      const res = await api.orgs[":orgId"].transactions[":id"].$patch({ param: { orgId, id }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.orgs[":orgId"].transactions[":id"].$delete({ param: { orgId, id } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: refresh,
    onError,
  });

  // Validação por célula: só envia se o campo isolado for válido.
  const saveField = (id: string, json: Partial<TransactionInput>) => {
    const parsed = transactionSchema.partial().safeParse(json);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Valor inválido.");
    update.mutate({ id, json: parsed.data });
  };

  if (book.isPending || accounts.isPending || people.isPending) return <main><p>Carregando…</p></main>;
  if (book.isError) return <main><p role="alert">{book.error.message}</p></main>;

  const accountOptions = (accounts.data ?? []).map((a) => ({ value: a.id, label: a.name }));
  const personOptions = [{ value: "", label: "—" }, ...(people.data ?? []).map((p) => ({ value: p.id, label: p.fullName }))];
  const accountName = new Map(accountOptions.map((a) => [a.value, a.label]));
  const personName = new Map(personOptions.map((p) => [p.value, p.label]));
  const activityOptions = [{ value: "", label: "—" }, ...(activities.data ?? []).map((a) => ({ value: a.id, label: a.title }))];
  const activityName = new Map(activityOptions.map((a) => [a.value, a.label]));
  const grantOptions = [{ value: "", label: "—" }, ...(grants.data ?? []).map((g) => ({ value: g.id, label: g.purpose }))];
  const grantName = new Map(grantOptions.map((g) => [g.value, g.label]));

  const all = book.data.rows;
  const balances = runningBalances(book.data.openingBalance ?? 0, all);
  const inMonth = (date: string) => month === -1 || Number(date.slice(5, 7)) - 1 === month;
  const indexes = all.map((_, i) => i).filter((i) => inMonth(all[i]!.date));
  // Linhas vêm ordenadas por data: o saldo anterior é o da última linha antes do início do período.
  const periodStart = month === -1 ? `${year}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const periodOpening = balances.findLast((_, i) => all[i]!.date < periodStart) ?? book.data.openingBalance ?? 0;
  const totals = summarize(indexes.map((i) => all[i]!));
  const closing = indexes.length ? balances[indexes.at(-1)!]! : periodOpening;

  if (accountOptions.length === 0) {
    return (
      <main>
        <h1>Caixa</h1>
        <p>Antes de lançar, cadastre pelo menos uma conta em <Link to="/orgs/$orgId/accounts" params={{ orgId }}>Contas</Link>.</p>
      </main>
    );
  }

  return (
    <main className="min-w-0">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="mb-0">Caixa</h1>
        <label htmlFor="cash-month" className="mt-0">Período</label>
        <select id="cash-month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          <option value={-1}>Ano todo</option>
          {months.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
      </div>

      {book.data.openingBalance === null && (
        <p className="mt-2 text-amber-800">
          O saldo inicial de {year} não foi cadastrado, então os saldos partem de zero. Cadastre em{" "}
          <Link to="/orgs/$orgId/year" params={{ orgId }}>Parâmetros do ano</Link>.
        </p>
      )}

      <dl className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Saldo anterior", periodOpening],
          ["Entradas", totals.income],
          ["Saídas", totals.expense],
          ["Resultado", totals.result],
          ["Saldo final", closing],
        ].map(([label, value]) => (
          <div key={label} className="rounded border border-zinc-200 p-3">
            <dt className="text-xs text-zinc-600">{label}</dt>
            <dd className="font-semibold tabular-nums">{formatBRL(value as number)}</dd>
          </div>
        ))}
      </dl>

      {error && <p role="alert" className="mb-2">{error}</p>}

      {month !== -1 && (
        <MonthStatus
          label={`${months[month]}/${year}`}
          closing={closedMonths.get(month + 1)}
          pending={setClosed.isPending}
          onToggle={(close) => setClosed.mutate(close)}
        />
      )}

      {accountOptions.length > 1 && <TransferForm orgId={orgId} accountOptions={accountOptions} onDone={refresh} onError={setError} />}

      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[88rem] border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className={headClass}>Data</th>
              <th scope="col" className={headClass}>Descrição</th>
              <th scope="col" className={headClass}>Categoria</th>
              <th scope="col" className={`${headClass} text-right`}>Entrada</th>
              <th scope="col" className={`${headClass} text-right`}>Saída</th>
              <th scope="col" className={headClass}>Conta</th>
              <th scope="col" className={headClass}>Pessoa</th>
              <th scope="col" className={headClass}>Atividade</th>
              <th scope="col" className={headClass}>Verba</th>
              <th scope="col" className={headClass}>Terceiros</th>
              <th scope="col" className={`${headClass} text-right`}>Saldo</th>
              <th scope="col" className={headClass}>Comprovantes</th>
              <th scope="col" className={headClass}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {indexes.map((i) => {
              const t = all[i]!;
              const locked = closedMonths.has(Number(t.date.slice(5, 7)));
              const amountCell = (
                <EditableCell
                      readOnly={locked}
                  label={`Valor de ${t.description}`}
                  display={<span className="tabular-nums">{toText(t.amount)}</span>}
                  initial={toText(t.amount)}
                  align="right"
                  onSave={(v) => {
                    const amount = parseBRL(v);
                    if (amount === null) return setError(`Valor inválido: "${v}".`);
                    saveField(t.id, { amount });
                  }}
                />
              );
              const canSplit = !locked && !t.transferId && t.category !== "monthly_fee";
              return (
                <Fragment key={t.id}>
                <tr className={t.thirdParty ? "bg-zinc-50 text-zinc-600" : undefined}>
                  <td className={cellClass}>
                    <EditableCell readOnly={locked} label={`Data de ${t.description}`} display={formatDate(t.date)} initial={t.date} input="date" onSave={(date) => saveField(t.id, { date })} />
                  </td>
                  <td className={cellClass}>
                    <EditableCell readOnly={locked} label={`Descrição de ${t.description}`} display={t.description} initial={t.description} onSave={(description) => saveField(t.id, { description })} />
                  </td>
                  <td className={cellClass}>
                    {t.transferId ? (
                      <span className="block px-2 py-1">{transactionCategories[t.category].label}</span>
                    ) : (
                      <EditableCell
                      readOnly={locked}
                        label={`Categoria de ${t.description}`}
                        display={transactionCategories[t.category].label}
                        initial={t.category}
                        options={categoryOptions}
                        onSave={(category) => saveField(t.id, { category: category as TransactionCategory })}
                      />
                    )}
                  </td>
                  <td className={cellClass}>{t.direction === "in" ? amountCell : null}</td>
                  <td className={cellClass}>{t.direction === "out" ? amountCell : null}</td>
                  <td className={cellClass}>
                    <EditableCell readOnly={locked} label={`Conta de ${t.description}`} display={accountName.get(t.accountId) ?? "?"} initial={t.accountId} options={accountOptions} onSave={(accountId) => saveField(t.id, { accountId })} />
                  </td>
                  <td className={cellClass}>
                    {t.transferId ? <span className="block px-2 py-1">—</span> : <EditableCell
                      readOnly={locked}
                      label={`Pessoa de ${t.description}`}
                      display={personName.get(t.personId ?? "") ?? "—"}
                      initial={t.personId ?? ""}
                      options={personOptions}
                      onSave={(personId) => saveField(t.id, { personId: personId || null })}
                    />}
                  </td>
                  <td className={cellClass}>
                    <EditableCell
                      readOnly={locked}
                      label={`Atividade de ${t.description}`}
                      display={activityName.get(t.activityId ?? "") ?? "—"}
                      initial={t.activityId ?? ""}
                      options={activityOptions}
                      onSave={(activityId) => saveField(t.id, { activityId: activityId || null })}
                    />
                  </td>
                  <td className={cellClass}>
                    <EditableCell
                      readOnly={locked}
                      label={`Verba de ${t.description}`}
                      display={grantName.get(t.grantId ?? "") ?? "—"}
                      initial={t.grantId ?? ""}
                      options={grantOptions}
                      onSave={(grantId) => saveField(t.id, { grantId: grantId || null })}
                    />
                  </td>
                  <td className={`${cellClass} px-2 text-center`}>
                    <input
                      type="checkbox"
                      aria-label={`Dinheiro de terceiros: ${t.description}`}
                      checked={t.thirdParty}
                      disabled={!!t.transferId || locked}
                      onChange={(e) => saveField(t.id, { thirdParty: e.target.checked })}
                    />
                  </td>
                  <td className={`${cellClass} px-2 text-right tabular-nums`}>{toText(balances[i]!)}</td>
                  <td className={cellClass}>
                    <AttachmentsCell orgId={orgId} transactionId={t.id} description={t.description} attachments={t.attachments} onChange={refresh} onError={setError} />
                  </td>
                  <td className={`${cellClass} px-2`}>
                    {canSplit && (
                      <button type="button" className="mr-1" aria-label={`Dividir ${t.description}`} onClick={() => setSplitting(splitting === t.id ? null : t.id)}>
                        Dividir
                      </button>
                    )}
                    {locked ? <span className="text-xs text-zinc-500">Mês fechado</span> : <button
                      type="button"
                      aria-label={`Excluir ${t.description}`}
                      onClick={() =>
                        void ask({
                          message: t.transferId
                            ? `Excluir a transferência "${t.description}"? As duas pernas (saída e entrada) são excluídas juntas.`
                            : `Excluir "${t.description}"? Ele continua guardado no histórico.`,
                          confirmLabel: "Excluir",
                          danger: true,
                        }).then((ok) => ok && remove.mutate(t.id))
                      }
                    >
                      Excluir
                    </button>}
                  </td>
                </tr>
                {splitting === t.id && (
                  <tr>
                    <td colSpan={13} className="border-b border-zinc-200 bg-blue-50/40 p-3">
                      <SplitForm
                        orgId={orgId}
                        transaction={t}
                        grantOptions={grantOptions}
                        onDone={async () => {
                          setSplitting(null);
                          await refresh();
                        }}
                        onCancel={() => setSplitting(null)}
                        onError={setError}
                      />
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
            {!(month !== -1 && closedMonths.has(month + 1)) && <NewRow
              orgId={orgId}
              accountOptions={accountOptions}
              personOptions={personOptions}
              activityOptions={activityOptions}
              grantOptions={grantOptions}
              defaultDate={
                year === currentYear && (month === -1 || month === new Date().getMonth())
                  ? today()
                  : `${year}-${String(month === -1 ? 1 : month + 1).padStart(2, "0")}-01`
              }
              onCreated={refresh}
              onError={setError}
            />}
          </tbody>
        </table>
      </div>
      {indexes.length === 0 && <p className="mt-2 text-sm text-zinc-600">Nenhum lançamento neste período. Use a linha em branco para lançar.</p>}
      <p className="mt-2 text-sm text-zinc-600">
        Mensalidades e anuidades são registradas em <Link to="/orgs/$orgId/monthly-fees" params={{ orgId }}>Contribuições</Link> e aparecem aqui automaticamente.
      </p>
    </main>
  );
}

function NewRow(props: {
  orgId: string;
  accountOptions: { value: string; label: string }[];
  personOptions: { value: string; label: string }[];
  activityOptions: { value: string; label: string }[];
  grantOptions: { value: string; label: string }[];
  defaultDate: string;
  onCreated: () => Promise<unknown>;
  onError: (message: string) => void;
}) {
  const { orgId, accountOptions, personOptions, activityOptions, grantOptions, defaultDate, onCreated, onError } = props;
  const blank = (keep?: Draft): Draft => ({
    date: keep?.date ?? defaultDate,
    description: "",
    category: keep?.category ?? "donation",
    amount: "",
    accountId: keep?.accountId ?? accountOptions[0]!.value,
    personId: "",
    // Mantém a atividade para lançar várias compras do mesmo evento seguidas.
    activityId: keep?.activityId ?? "",
    grantId: keep?.grantId ?? "",
    thirdParty: false,
  });
  const [draft, setDraft] = useState<Draft>(() => blank());
  const firstField = useRef<HTMLInputElement>(null);

  const create = useMutation({
    mutationFn: async (json: TransactionInput) => {
      const res = await api.orgs[":orgId"].transactions.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: async () => {
      // Mantém data, conta e categoria para lançar vários seguidos (ex.: mensalidades do mês).
      setDraft(blank(draft));
      await onCreated();
      firstField.current?.focus();
    },
    onError: (e: Error) => onError(e.message),
  });

  const submit = () => {
    const parsed = transactionSchema.safeParse({
      ...draft,
      amount: parseBRL(draft.amount),
      personId: draft.personId || null,
      activityId: draft.activityId || null,
      grantId: draft.grantId || null,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return onError(issue?.path[0] === "amount" && issue.code === "invalid_type" ? "Informe o valor (ex.: 10,00)." : (issue?.message ?? "Dados inválidos."));
    }
    create.mutate(parsed.data);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  };
  const set = <K extends keyof Draft>(key: K) => (value: Draft[K]) => setDraft({ ...draft, [key]: value });
  const direction = transactionCategories[draft.category].direction;
  const amountInput = (
    <input aria-label="Valor do novo lançamento" inputMode="decimal" placeholder="0,00" className="w-full text-right" value={draft.amount} onChange={(e) => set("amount")(e.target.value)} onKeyDown={onKey} />
  );

  return (
    <tr className="bg-blue-50/40">
      <td className={`${cellClass} p-1`}>
        <input aria-label="Data do novo lançamento" type="date" className="w-full" value={draft.date} onChange={(e) => set("date")(e.target.value)} onKeyDown={onKey} />
      </td>
      <td className={`${cellClass} p-1`}>
        <input ref={firstField} aria-label="Descrição do novo lançamento" placeholder="Novo lançamento…" className="w-full" value={draft.description} onChange={(e) => set("description")(e.target.value)} onKeyDown={onKey} />
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Categoria do novo lançamento" className="w-full" value={draft.category} onChange={(e) => set("category")(e.target.value as TransactionCategory)} onKeyDown={onKey}>
          {newRowCategoryOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>{direction === "in" ? amountInput : null}</td>
      <td className={`${cellClass} p-1`}>{direction === "out" ? amountInput : null}</td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Conta do novo lançamento" className="w-full" value={draft.accountId} onChange={(e) => set("accountId")(e.target.value)} onKeyDown={onKey}>
          {accountOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Pessoa do novo lançamento" className="w-full" value={draft.personId} onChange={(e) => set("personId")(e.target.value)} onKeyDown={onKey}>
          {personOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Atividade do novo lançamento" className="w-full" value={draft.activityId} onChange={(e) => set("activityId")(e.target.value)} onKeyDown={onKey}>
          {activityOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Verba do novo lançamento" className="w-full" value={draft.grantId} onChange={(e) => set("grantId")(e.target.value)} onKeyDown={onKey}>
          {grantOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} px-2 text-center`}>
        <input type="checkbox" aria-label="Novo lançamento é dinheiro de terceiros" checked={draft.thirdParty} onChange={(e) => set("thirdParty")(e.target.checked)} />
      </td>
      <td className={cellClass} />
      <td className={`${cellClass} px-2 text-xs text-zinc-500`}>Anexe depois de lançar</td>
      <td className={`${cellClass} p-1`}>
        <button type="button" onClick={submit} disabled={create.isPending}>Lançar</button>
      </td>
    </tr>
  );
}

function TransferForm(props: {
  orgId: string;
  accountOptions: { value: string; label: string }[];
  onDone: () => Promise<unknown>;
  onError: (message: string) => void;
}) {
  const { orgId, accountOptions, onDone, onError } = props;
  const [draft, setDraft] = useState({ date: today(), fromAccountId: accountOptions[0]!.value, toAccountId: accountOptions[1]!.value, amount: "" });

  const transfer = useMutation({
    mutationFn: async (json: ReturnType<typeof transferSchema.parse>) => {
      const res = await api.orgs[":orgId"].transactions.transfer.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: async () => {
      setDraft({ ...draft, amount: "" });
      await onDone();
    },
    onError: (e: Error) => onError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = transferSchema.safeParse({ ...draft, amount: parseBRL(draft.amount) });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return onError(issue?.path[0] === "amount" && issue.code === "invalid_type" ? "Informe o valor da transferência (ex.: 50,00)." : (issue?.message ?? "Dados inválidos."));
    }
    transfer.mutate(parsed.data);
  }

  const select = (key: "fromAccountId" | "toAccountId", label: string) => (
    <div className="grid gap-1">
      <label htmlFor={`transfer-${key}`} className="mt-0">{label}</label>
      <select id={`transfer-${key}`} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
        {accountOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );

  return (
    <details className="mb-4">
      <summary className="cursor-pointer font-semibold">Transferir entre contas</summary>
      <p className="mt-1 text-sm text-zinc-600">Ex.: depositar no banco o dinheiro em espécie. Não conta como entrada nem saída, só muda a conta.</p>
      <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor="transfer-date" className="mt-0">Data</label>
          <input id="transfer-date" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
        </div>
        {select("fromAccountId", "De")}
        {select("toAccountId", "Para")}
        <div className="grid gap-1">
          <label htmlFor="transfer-amount" className="mt-0">Valor (R$)</label>
          <input id="transfer-amount" inputMode="decimal" placeholder="0,00" className="w-28 text-right" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
        </div>
        <button type="submit" disabled={transfer.isPending}>{transfer.isPending ? "Transferindo…" : "Transferir"}</button>
      </form>
    </details>
  );
}

function MonthStatus(props: {
  label: string;
  closing: { closedAt: string; closedBy: string } | undefined;
  pending: boolean;
  onToggle: (close: boolean) => void;
}) {
  const { label, closing, pending, onToggle } = props;
  const { confirm: ask } = useFeedback();
  return closing ? (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
      <span>
        <strong>{label} está fechado</strong> desde {new Date(closing.closedAt).toLocaleDateString("pt-BR")} ({closing.closedBy}). Os lançamentos deste mês
        não podem ser criados, alterados nem excluídos.
      </span>
      <button type="button" disabled={pending} onClick={() => void ask({ message: `Reabrir ${label}? A reabertura fica registrada no histórico.`, confirmLabel: "Reabrir mês" }).then((ok) => ok && onToggle(false))}>
        Reabrir mês
      </button>
    </div>
  ) : (
    <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
      <span className="text-zinc-600">Conferiu {label} com o extrato?</span>
      <button
        type="button"
        disabled={pending}
        onClick={() => void ask({ message: `Fechar ${label}? Ninguém poderá lançar, alterar ou excluir lançamentos deste mês até ele ser reaberto.`, confirmLabel: "Fechar mês" }).then((ok) => ok && onToggle(true))}
      >
        Fechar mês
      </button>
    </div>
  );
}

// Divide um lançamento em duas partes (ex.: parte paga com a verba, parte com as inscrições).
function SplitForm(props: {
  orgId: string;
  transaction: { id: string; description: string; amount: number; grantId: string | null };
  grantOptions: { value: string; label: string }[];
  onDone: () => Promise<unknown>;
  onCancel: () => void;
  onError: (message: string) => void;
}) {
  const { orgId, transaction: t, grantOptions, onDone, onCancel, onError } = props;
  const [firstText, setFirstText] = useState("");
  const [firstGrant, setFirstGrant] = useState(t.grantId ?? grantOptions[1]?.value ?? "");
  const [secondGrant, setSecondGrant] = useState("");
  const first = parseBRL(firstText);
  const second = first !== null ? t.amount - first : null;

  const split = useMutation({
    mutationFn: async () => {
      const parsed = splitSchema.safeParse({
        parts: [
          { amount: first, grantId: firstGrant || null },
          { amount: second, grantId: secondGrant || null },
        ],
      });
      if (!parsed.success) throw new Error(`Informe um valor entre R$ 0,01 e ${formatBRL(t.amount - 1)} para a primeira parte.`);
      const res = await api.orgs[":orgId"].transactions[":id"].split.$post({ param: { orgId, id: t.id }, json: parsed.data });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: onDone,
    onError: (e: Error) => onError(e.message),
  });

  const grantSelect = (id: string, value: string, set: (v: string) => void) => (
    <select id={id} value={value} onChange={(e) => set(e.target.value)}>
      {grantOptions.map((o) => <option key={o.value} value={o.value}>{o.label === "—" ? "Sem verba" : o.label}</option>)}
    </select>
  );

  return (
    <div className="grid gap-2 text-sm">
      <p>
        Dividir <strong>{t.description}</strong> ({formatBRL(t.amount)}) em duas partes. As duas mantêm data, conta, categoria, atividade e comprovantes.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor={`split-first-${t.id}`} className="mt-0">Parte 1 (R$)</label>
          <input id={`split-first-${t.id}`} inputMode="decimal" className="w-28 text-right" value={firstText} onChange={(e) => setFirstText(e.target.value)} placeholder="0,00" />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`split-first-grant-${t.id}`} className="mt-0">Verba da parte 1</label>
          {grantSelect(`split-first-grant-${t.id}`, firstGrant, setFirstGrant)}
        </div>
        <div className="grid gap-1">
          <span className="text-sm font-semibold">Parte 2</span>
          <span className="py-1 tabular-nums">{second !== null && second > 0 ? formatBRL(second) : "—"}</span>
        </div>
        <div className="grid gap-1">
          <label htmlFor={`split-second-grant-${t.id}`} className="mt-0">Verba da parte 2</label>
          {grantSelect(`split-second-grant-${t.id}`, secondGrant, setSecondGrant)}
        </div>
        <button type="button" disabled={split.isPending} onClick={() => split.mutate()}>{split.isPending ? "Dividindo…" : "Dividir"}</button>
        <button type="button" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}
