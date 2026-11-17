import {
  formatBRL,
  matchesFilters,
  noFilters,
  NONE,
  type CashFilters,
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
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { ArrowLeftRight, ChevronDown, ChevronLeft, ChevronRight, Filter, Handshake, Lock, LockOpen, Plus, Split, Trash2, Wallet, X, Zap, type LucideIcon } from "lucide-react";
import { useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { api, apiError } from "../api";
import { EmptyState } from "../components/EmptyState";
import { useFeedback } from "../components/Feedback";
import { Field, selectedValue } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { Stat, StatGrid } from "../components/StatGrid";
import { useMediaQuery } from "../components/useMediaQuery";
import { useOrgYear } from "../org-year";
import { AttachmentsCell } from "../components/AttachmentsCell";
import { EditableCell, optionList } from "../components/EditableCell";
import { formatDate } from "./people";

const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
// Transferências têm rota própria (duas pernas): ficam fora das listas de categoria.
// Agrupadas em Entradas e Saídas: o nome da opção fica curto, sem prefixo.
const categoryOptions = Object.entries(transactionCategories).filter(([value]) => !isTransfer(value)).map(([value, c]) => ({
  value,
  label: c.label,
  group: c.direction === "in" ? "Entradas" : "Saídas",
}));
// Mensalidade nova vai pela tela Mensalidades (precisa dos meses); aqui só aparece nas linhas já existentes.
const newRowCategoryOptions = categoryOptions.filter((o) => o.value !== "monthly_fee");
const toText = (cents: number) => formatBRL(cents).replace(/R\$\s?/, "");

// A classe table do daisyUI já põe as bordas; as células ficam sem espaçamento porque o editor ocupa a célula inteira.
const cellClass = "p-0 align-middle";
const headClass = "px-2";

// Fundo fraco pela direção: verde entrada, vermelho saída. Terceiros em cinza e transferência sem cor, porque não são entrada nem saída da sociedade.
const rowTint = (t: { thirdParty: boolean; transferId: string | null; direction: "in" | "out" }) =>
  t.thirdParty ? "bg-base-200 text-base-content/70" : t.transferId ? undefined : t.direction === "in" ? "bg-success/8" : "bg-error/8";

type Draft = { date: string; description: string; category: TransactionCategory; amount: string; accountId: string; personId: string; activityId: string; grantId: string };

export function CashPage() {
  const { confirm: ask } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/caixa" });
  const queryClient = useQueryClient();
  const currentYear = new Date().getFullYear();
  const { year } = useOrgYear();
  const search = useSearch({ from: "/authed/sociedades/$orgId/caixa" });
  const [month, setMonth] = useState(search.mes ? search.mes - 1 : new Date().getMonth()); // 0-11, ou -1 para o ano todo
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
  const [transferring, setTransferring] = useState(false);
  const [filters, setFilters] = useState<CashFilters>(noFilters);
  // md do Tailwind: abaixo disso a tabela não cabe e o Caixa vira uma lista de cartões.
  const wide = useMediaQuery("(min-width: 768px)");
  const { toast } = useFeedback();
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
    onSuccess: (_, close) => {
      toast(close ? `${monthLabel} fechado. Os lançamentos dele não podem mais ser mudados.` : `${monthLabel} reaberto.`);
      return queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "closings", year] });
    },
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
    onSuccess: () => {
      toast("Lançamento excluído. Ele continua no Histórico.");
      return refresh();
    },
    onError,
  });

  // Validação por célula: só envia se o campo isolado for válido.
  const saveField = (id: string, json: Partial<TransactionInput>) => {
    const parsed = transactionSchema.partial().safeParse(json);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Valor inválido.");
    update.mutate({ id, json: parsed.data });
  };

  const header = (actions?: ReactNode) => (
    <PageHeader title="Caixa" description="Todas as entradas e saídas de dinheiro, numa tabela que funciona como uma planilha: clique numa célula para corrigir." actions={actions} />
  );
  if (book.isPending || accounts.isPending || people.isPending) return <main>{header()}<Loading /></main>;
  if (book.isError) return <main>{header()}<p role="alert" className="alert alert-error alert-soft">{book.error.message}</p></main>;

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
  const filtering = Object.values(filters).some(Boolean);
  const shown = filtering ? indexes.filter((i) => matchesFilters(all[i]!, filters)) : indexes;
  const shownTotals = summarize(shown.map((i) => all[i]!));
  const setFilter = <K extends keyof CashFilters>(key: K) => (value: CashFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  // Um campo por coluna; o mesmo conjunto aparece na linha de filtros da tabela e no bloco do celular.
  const linkOptions = (options: { value: string; label: string }[], none: string) => [
    <option key="" value="">Todas</option>,
    <option key={NONE} value={NONE}>{none}</option>,
    ...options.filter((o) => o.value).map((o) => <option key={o.value} value={o.value}>{o.label}</option>),
  ];
  const filterFields = {
    text: <input type="search" aria-label="Filtrar pela descrição" placeholder="Buscar…" className="input-sm" value={filters.text} onChange={(e) => setFilter("text")(e.target.value)} />,
    category: (
      <select aria-label="Filtrar pela categoria" className="select-sm" value={filters.category} onChange={(e) => setFilter("category")(e.target.value)}>
        {selectedValue}
        <option value="">Todas</option>
        {optionList(Object.entries(transactionCategories).map(([value, c]) => ({ value, label: c.label, group: c.direction === "in" ? "Entradas" : "Saídas" })))}
      </select>
    ),
    direction: (
      <select aria-label="Filtrar entradas ou saídas" className="select-sm" value={filters.direction} onChange={(e) => setFilter("direction")(e.target.value as CashFilters["direction"])}>
        <option value="">Entradas e saídas</option>
        <option value="in">Só entradas</option>
        <option value="out">Só saídas</option>
      </select>
    ),
    account: (
      <select aria-label="Filtrar pela conta" className="select-sm" value={filters.account} onChange={(e) => setFilter("account")(e.target.value)}>
        {selectedValue}
        <option value="">Todas</option>
        {accountOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    ),
    person: (
      <select aria-label="Filtrar pela pessoa" className="select-sm" value={filters.person} onChange={(e) => setFilter("person")(e.target.value)}>
        {selectedValue}
        {linkOptions(personOptions, "Sem pessoa")}
      </select>
    ),
    activity: (
      <select aria-label="Filtrar pela atividade" className="select-sm" value={filters.activity} onChange={(e) => setFilter("activity")(e.target.value)}>
        {selectedValue}
        {linkOptions(activityOptions, "Sem atividade")}
      </select>
    ),
    grant: (
      <select aria-label="Filtrar pela verba" className="select-sm" value={filters.grant} onChange={(e) => setFilter("grant")(e.target.value)}>
        {selectedValue}
        {linkOptions(grantOptions, "Sem verba")}
      </select>
    ),
    receipt: (
      <select aria-label="Filtrar pelos comprovantes" className="select-sm" value={filters.receipt} onChange={(e) => setFilter("receipt")(e.target.value as CashFilters["receipt"])}>
        <option value="">Todos</option>
        <option value="with">Com comprovante</option>
        <option value="without">Sem comprovante</option>
      </select>
    ),
  };
  // Campos de cada lançamento, montados uma vez: a tabela (computador) e o cartão (celular) usam os mesmos.
  const rows = shown.map((i) => {
    const t = all[i]!;
    const locked = closedMonths.has(Number(t.date.slice(5, 7)));
    const canSplit = !locked && !t.transferId && t.category !== "monthly_fee";
    return {
      i,
      t,
      amount: (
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
      ),
      date: (
        <EditableCell readOnly={locked} label={`Data de ${t.description}`} display={formatDate(t.date)} initial={t.date} input="date" onSave={(date) => saveField(t.id, { date })} />
      ),
      description: (
        <EditableCell
          readOnly={locked}
          label={`Descrição de ${t.description}`}
          display={
            <>
              {t.description}
              {t.thirdParty && <span className="badge badge-sm badge-neutral badge-soft ml-2 align-middle">terceiros</span>}
            </>
          }
          initial={t.description}
          onSave={(description) => saveField(t.id, { description })}
        />
      ),
      category: t.transferId ? (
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
      ),
      account: (
        <EditableCell readOnly={locked} label={`Conta de ${t.description}`} display={accountName.get(t.accountId) ?? "?"} initial={t.accountId} options={accountOptions} onSave={(accountId) => saveField(t.id, { accountId })} />
      ),
      person: t.transferId ? (
        <span className="block px-2 py-1">—</span>
      ) : (
        <EditableCell
          readOnly={locked}
          label={`Pessoa de ${t.description}`}
          display={personName.get(t.personId ?? "") ?? "—"}
          initial={t.personId ?? ""}
          options={personOptions}
          onSave={(personId) => saveField(t.id, { personId: personId || null })}
        />
      ),
      activity: (
        <EditableCell
          readOnly={locked}
          label={`Atividade de ${t.description}`}
          display={activityName.get(t.activityId ?? "") ?? "—"}
          initial={t.activityId ?? ""}
          options={activityOptions}
          onSave={(activityId) => saveField(t.id, { activityId: activityId || null })}
        />
      ),
      grant: (
        <EditableCell
          readOnly={locked}
          label={`Verba de ${t.description}`}
          display={grantName.get(t.grantId ?? "") ?? "—"}
          initial={t.grantId ?? ""}
          options={grantOptions}
          onSave={(grantId) => saveField(t.id, { grantId: grantId || null })}
        />
      ),
      attachments: (
        <AttachmentsCell orgId={orgId} transactionId={t.id} description={t.description} attachments={t.attachments} onChange={refresh} onError={setError} />
      ),
      actions: locked ? (
        <span className="badge badge-soft badge-warning whitespace-nowrap"><Lock aria-hidden className="size-3" /> Mês fechado</span>
      ) : (
          <RowActions
            id={t.id}
            description={t.description}
            items={[
              ...(canSplit ? [{ label: "Dividir em duas partes", icon: Split, onClick: () => setSplitting(t.id) }] : []),
              ...(t.transferId
                ? []
                : [{
                    label: t.thirdParty ? "Não é dinheiro de terceiros" : "Marcar como dinheiro de terceiros",
                    icon: Handshake,
                    onClick: () => saveField(t.id, { thirdParty: !t.thirdParty }),
                  }]),
              {
                label: "Excluir",
                icon: Trash2,
                danger: true,
                onClick: () =>
                  void ask({
                    message: t.transferId
                      ? `Excluir a transferência "${t.description}"? As duas pernas (saída e entrada) são excluídas juntas.`
                      : `Excluir "${t.description}"? Ele continua guardado no histórico.`,
                    confirmLabel: "Excluir",
                    danger: true,
                  }).then((ok) => ok && remove.mutate(t.id)),
              },
            ]}
          />
      ),
    };
  });
  // Linhas vêm ordenadas por data: o saldo anterior é o da última linha antes do início do período.
  const periodStart = month === -1 ? `${year}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const periodOpening = balances.findLast((_, i) => all[i]!.date < periodStart) ?? book.data.openingBalance ?? 0;
  const totals = summarize(indexes.map((i) => all[i]!));
  const closing = indexes.length ? balances[indexes.at(-1)!]! : periodOpening;
  const splitTransaction = all.find((t) => t.id === splitting);

  if (accountOptions.length === 0) {
    return (
      <main>
        {header()}
        <EmptyState
          icon={Wallet}
          action={<Link to="/sociedades/$orgId/contas" params={{ orgId }} className="btn btn-primary"><Plus aria-hidden className="size-4" /> Cadastrar conta</Link>}
        >
          <p>Antes de lançar, cadastre pelo menos uma conta (por exemplo, a conta do banco e o dinheiro em espécie).</p>
        </EmptyState>
      </main>
    );
  }

  const monthLabel = `${months[month]}/${year}`;
  const monthClosing = month === -1 ? undefined : closedMonths.get(month + 1);

  return (
    <main>
      {header(
        <>
          {/* Principal: no celular é o único jeito de lançar (o "Lançar" da linha nova só existe na tabela do computador). */}
          <Link to="/sociedades/$orgId/caixa/lancamento-rapido" params={{ orgId }} className="btn btn-primary btn-sm min-h-10 font-medium">
            <Zap aria-hidden className="size-4" /> Lançamento rápido
          </Link>
          {accountOptions.length > 1 && (
            <button type="button" onClick={() => setTransferring(true)}>
              <ArrowLeftRight aria-hidden className="size-4" /> Transferir entre contas
            </button>
          )}
          {month !== -1 && !monthClosing && (
            <button
              type="button"
              disabled={setClosed.isPending}
              onClick={() =>
                void ask({
                  title: `Conferiu ${monthLabel} com o extrato?`,
                  message: `Fechar ${monthLabel}? Ninguém poderá lançar, alterar ou excluir lançamentos deste mês até ele ser reaberto.`,
                  confirmLabel: "Fechar mês",
                }).then((ok) => ok && setClosed.mutate(true))
              }
            >
              <Lock aria-hidden className="size-4" /> Fechar {months[month]}
            </button>
          )}
        </>,
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label htmlFor="cash-month" className="m-0">Período</label>
        <div className="join">
          <button type="button" className="join-item bg-base-100" aria-label="Mês anterior" disabled={month <= 0} onClick={() => setMonth(month - 1)}>
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          <select id="cash-month" className="join-item w-auto" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            <option value={-1}>Ano todo</option>
            {months.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
          <button type="button" className="join-item bg-base-100" aria-label="Próximo mês" disabled={month === -1 || month === 11} onClick={() => setMonth(month + 1)}>
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </div>
      </div>

      <div className="grid gap-4">
        {book.data.openingBalance === null && (
          <div role="note" className="alert alert-warning alert-soft">
            <span>O saldo inicial de {year} não foi cadastrado, então os saldos partem de zero.</span>
            <Link to="/sociedades/$orgId/parametros" params={{ orgId }} className="btn btn-sm">Cadastrar em Parâmetros do ano</Link>
          </div>
        )}

        <StatGrid>
          <Stat label="Saldo anterior" value={formatBRL(periodOpening)} />
          <Stat label="Entradas" value={formatBRL(totals.income)} tone="text-success" />
          <Stat label="Saídas" value={formatBRL(totals.expense)} tone="text-error" />
          <Stat label="Resultado" value={formatBRL(totals.result)} tip="Entradas menos saídas do período, sem o dinheiro de terceiros." />
          <Stat
            label="Saldo final"
            value={formatBRL(closing)}
            tip="Quanto há nas contas no fim do período. Inclui o dinheiro de terceiros, por isso pode ser diferente do saldo anterior somado ao resultado."
          />
        </StatGrid>

        {error && <p role="alert" className="alert alert-error alert-soft">{error}</p>}

        {monthClosing && (
          <div role="status" className="alert alert-warning alert-soft">
            <Lock aria-hidden className="size-5" />
            <span>
              <strong>{monthLabel} está fechado</strong> desde {new Date(monthClosing.closedAt).toLocaleDateString("pt-BR")} ({monthClosing.closedBy}). Os lançamentos
              deste mês não podem ser criados, alterados nem excluídos.
            </span>
            <button
              type="button"
              disabled={setClosed.isPending}
              onClick={() => void ask({ message: `Reabrir ${monthLabel}? A reabertura fica registrada no histórico.`, confirmLabel: "Reabrir mês" }).then((ok) => ok && setClosed.mutate(false))}
            >
              <LockOpen aria-hidden className="size-4" /> Reabrir mês
            </button>
          </div>
        )}

      {!wide && (
        <details className="collapse collapse-arrow border border-base-300 bg-base-100" open={filtering || undefined}>
          <summary className="collapse-title font-semibold">
            <Filter aria-hidden className="mr-1 inline size-4" /> Filtrar lançamentos{filtering && " (filtro ativo)"}
          </summary>
          <div className="collapse-content grid gap-3 sm:grid-cols-2">
            <Field id="filter-text" label="Descrição">{filterFields.text}</Field>
            <Field id="filter-direction" label="Entrada ou saída">{filterFields.direction}</Field>
            <Field id="filter-category" label="Categoria">{filterFields.category}</Field>
            <Field id="filter-account" label="Conta">{filterFields.account}</Field>
            <Field id="filter-person" label="Pessoa">{filterFields.person}</Field>
            <Field id="filter-activity" label="Atividade">{filterFields.activity}</Field>
            <Field id="filter-grant" label="Verba">{filterFields.grant}</Field>
            <Field id="filter-receipt" label="Comprovantes">{filterFields.receipt}</Field>
          </div>
        </details>
      )}

      {filtering && (
        <p role="status" className="alert alert-info alert-soft flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content">
          <span>
            <strong>Filtro ativo:</strong> {shown.length} de {indexes.length} lançamentos do período · Entradas {formatBRL(shownTotals.income)} · Saídas {formatBRL(shownTotals.expense)}
          </span>
          <button type="button" className="btn-sm" onClick={() => setFilters(noFilters)}>
            <X aria-hidden className="size-4" /> Limpar filtros
          </button>
        </p>
      )}

      {!wide ? (
        // Celular: um cartão por lançamento, com os mesmos campos da tabela (toque num campo para corrigir). Lançar é pelo Lançamento rápido.
        <>
          {rows.length > 0 && (
            <ul className="grid gap-3" aria-label="Lançamentos">
              {rows.map((r) => (
                <li key={r.t.id} className={`card card-border ${rowTint(r.t) ?? "bg-base-100"}`}>
                  <div className="card-body gap-1 p-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1 font-semibold">{r.description}</div>
                      <div className={`flex shrink-0 items-center font-semibold ${r.t.transferId ? "" : r.t.direction === "in" ? "text-success" : "text-error"}`}>
                        <span aria-hidden>{r.t.direction === "in" ? "+" : "−"}</span>
                        {r.amount}
                      </div>
                    </div>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 text-sm [&>dt]:text-base-content/70">
                      <dt>Data</dt>
                      <dd>{r.date}</dd>
                      <dt>Categoria</dt>
                      <dd>{r.category}</dd>
                      <dt>Conta</dt>
                      <dd>{r.account}</dd>
                      {!r.t.transferId && (
                        <>
                          <dt>Pessoa</dt>
                          <dd>{r.person}</dd>
                        </>
                      )}
                      <dt>Atividade</dt>
                      <dd>{r.activity}</dd>
                      <dt>Verba</dt>
                      <dd>{r.grant}</dd>
                      <dt>Saldo depois</dt>
                      <dd className="px-2 py-1 tabular-nums">{formatBRL(balances[r.i]!)}</dd>
                    </dl>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      {r.attachments}
                      {r.actions}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!(month !== -1 && closedMonths.has(month + 1)) && (
            <Link to="/sociedades/$orgId/caixa/lancamento-rapido" params={{ orgId }} className="btn btn-primary">
              <Plus aria-hidden className="size-4" /> Novo lançamento
            </Link>
          )}
        </>
      ) : (
      /* relative: o texto sr-only das células, posicionado em absoluto, fica preso a esta caixa e não alarga a página. */
      <div className="relative max-h-[75vh] overflow-auto rounded-box border border-base-300 bg-base-100">
        <table className="table table-sm table-pin-rows w-full min-w-[72rem]">
          <thead>
            <tr>
              {/* w-px: a coluna fica do tamanho do conteúdo e a sobra de largura vai para a descrição. */}
              <th scope="col" className={`${headClass} w-px`}>Data</th>
              <th scope="col" className={`${headClass} min-w-48`}>Descrição</th>
              <th scope="col" className={`${headClass} min-w-48`}>Categoria</th>
              <th scope="col" className={`${headClass} w-px text-right`}>Entrada</th>
              <th scope="col" className={`${headClass} w-px text-right`}>Saída</th>
              <th scope="col" className={`${headClass} min-w-32`}>Conta</th>
              <th scope="col" className={headClass}>Pessoa</th>
              <th scope="col" className={headClass}>Atividade</th>
              <th scope="col" className={headClass}>Verba</th>
              <th scope="col" className={`${headClass} w-px text-right`}>Saldo</th>
              <th scope="col" className={headClass}>Comprovantes</th>
              <th scope="col" className={`${headClass} w-px`}><span className="sr-only">Ações</span></th>
            </tr>
            {/* Filtros alinhados às colunas: ficam fixos junto com o cabeçalho ao rolar. */}
            <tr className="[&>td]:bg-base-200 [&>td]:px-1 [&>td]:py-1 [&>td]:font-normal">
              <td><span className="sr-only">Filtros</span></td>
              <td>{filterFields.text}</td>
              <td>{filterFields.category}</td>
              <td colSpan={2}>{filterFields.direction}</td>
              <td>{filterFields.account}</td>
              <td>{filterFields.person}</td>
              <td>{filterFields.activity}</td>
              <td>{filterFields.grant}</td>
              <td />
              <td>{filterFields.receipt}</td>
              <td>
                {filtering && (
                  <button type="button" className="btn-ghost btn-xs min-h-8 whitespace-nowrap" onClick={() => setFilters(noFilters)}>
                    <X aria-hidden className="size-4" /> Limpar
                  </button>
                )}
              </td>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.t.id} className={rowTint(r.t)}>
                <td className={cellClass}>{r.date}</td>
                <td className={cellClass}>{r.description}</td>
                <td className={cellClass}>{r.category}</td>
                <td className={cellClass}>{r.t.direction === "in" ? r.amount : null}</td>
                <td className={cellClass}>{r.t.direction === "out" ? r.amount : null}</td>
                <td className={cellClass}>{r.account}</td>
                <td className={cellClass}>{r.person}</td>
                <td className={cellClass}>{r.activity}</td>
                <td className={cellClass}>{r.grant}</td>
                <td className={`${cellClass} px-2 text-right tabular-nums`}>{toText(balances[r.i]!)}</td>
                <td className={cellClass}>{r.attachments}</td>
                <td className={`${cellClass} px-2`}>{r.actions}</td>
              </tr>
            ))}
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
      )}
      <div className="grid gap-1 text-sm text-base-content/70">
        {indexes.length > 0 && shown.length === 0 && <p>Nenhum lançamento do período passa nos filtros.</p>}
        {indexes.length === 0 && (
          <p>{monthClosing ? "Nenhum lançamento neste mês." : `Nenhum lançamento neste período. ${wide ? "Use a linha em branco para lançar." : "Toque em \"Novo lançamento\" para lançar."}`}</p>
        )}
        <p>
          Mensalidades e anuidades são registradas em <Link to="/sociedades/$orgId/contribuicoes" params={{ orgId }}>Contribuições</Link> e aparecem aqui automaticamente.
        </p>
      </div>
      </div>

      {accountOptions.length > 1 && (
        <FormDialog title="Transferir entre contas" open={transferring} onClose={() => setTransferring(false)}>
          <TransferForm
            orgId={orgId}
            accountOptions={accountOptions}
            onDone={async () => {
              setTransferring(false);
              toast("Transferência registrada.");
              await refresh();
            }}
          />
        </FormDialog>
      )}

      <FormDialog title="Dividir lançamento" open={!!splitTransaction} onClose={() => setSplitting(null)}>
        {splitTransaction && (
          <SplitForm
            orgId={orgId}
            transaction={splitTransaction}
            grantOptions={grantOptions}
            onDone={async () => {
              setSplitting(null);
              toast("Lançamento dividido em duas partes.");
              await refresh();
            }}
            onCancel={() => setSplitting(null)}
          />
        )}
      </FormDialog>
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
    // Enter numa opção da lista aberta só escolhe a opção; não lança.
    if (e.key === "Enter" && e.target === e.currentTarget) {
      e.preventDefault();
      submit();
    }
  };
  const set = <K extends keyof Draft>(key: K) => (value: Draft[K]) => setDraft({ ...draft, [key]: value });
  const direction = transactionCategories[draft.category].direction;
  const amountInput = (
    <input aria-label="Valor do novo lançamento" inputMode="decimal" placeholder="0,00" className="input-sm w-28 text-right" value={draft.amount} onChange={(e) => set("amount")(e.target.value)} onKeyDown={onKey} />
  );

  return (
    <tr className="bg-primary/5">
      <td className={`${cellClass} p-1`}>
        <input aria-label="Data do novo lançamento" type="date" className="input-sm w-26" value={draft.date} onChange={(e) => set("date")(e.target.value)} onKeyDown={onKey} />
      </td>
      <td className={`${cellClass} p-1`}>
        <input ref={firstField} aria-label="Descrição do novo lançamento" placeholder="Novo lançamento…" className="input-sm" value={draft.description} onChange={(e) => set("description")(e.target.value)} onKeyDown={onKey} />
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Categoria do novo lançamento" className="select-sm" value={draft.category} onChange={(e) => set("category")(e.target.value as TransactionCategory)} onKeyDown={onKey}>
          {optionList(newRowCategoryOptions)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>{direction === "in" ? amountInput : null}</td>
      <td className={`${cellClass} p-1`}>{direction === "out" ? amountInput : null}</td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Conta do novo lançamento" className="select-sm" value={draft.accountId} onChange={(e) => set("accountId")(e.target.value)} onKeyDown={onKey}>
          {accountOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Pessoa do novo lançamento" className="select-sm" value={draft.personId} onChange={(e) => set("personId")(e.target.value)} onKeyDown={onKey}>{selectedValue}
          {personOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Atividade do novo lançamento" className="select-sm" value={draft.activityId} onChange={(e) => set("activityId")(e.target.value)} onKeyDown={onKey}>{selectedValue}
          {activityOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select aria-label="Verba do novo lançamento" className="select-sm" value={draft.grantId} onChange={(e) => set("grantId")(e.target.value)} onKeyDown={onKey}>{selectedValue}
          {grantOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
      <td className={cellClass} />
      <td className={`${cellClass} px-2 text-xs text-base-content/70`}>Anexe depois de lançar</td>
      <td className={`${cellClass} p-1`}>
        <button type="button" className="btn-primary" onClick={submit} disabled={create.isPending}>
          <Plus aria-hidden className="size-4" /> Lançar
        </button>
      </td>
    </tr>
  );
}

function TransferForm(props: { orgId: string; accountOptions: { value: string; label: string }[]; onDone: () => Promise<unknown> }) {
  const { orgId, accountOptions, onDone } = props;
  const [draft, setDraft] = useState({ date: today(), fromAccountId: accountOptions[0]!.value, toAccountId: accountOptions[1]!.value, amount: "" });
  // O erro aparece dentro da janela: o aviso da página fica escondido atrás dela.
  const [error, setError] = useState<string | null>(null);

  const transfer = useMutation({
    mutationFn: async (json: ReturnType<typeof transferSchema.parse>) => {
      const res = await api.orgs[":orgId"].transactions.transfer.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: onDone,
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = transferSchema.safeParse({ ...draft, amount: parseBRL(draft.amount) });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(issue?.path[0] === "amount" && issue.code === "invalid_type" ? "Informe o valor da transferência (ex.: 50,00)." : (issue?.message ?? "Dados inválidos."));
    }
    setError(null);
    transfer.mutate(parsed.data);
  }

  const select = (key: "fromAccountId" | "toAccountId", label: string) => (
    <Field id={`transfer-${key}`} label={label}>
      <select value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
        {accountOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );

  return (
    <form onSubmit={submit} className="grid gap-3">
      <p className="text-sm text-base-content/70">Ex.: depositar no banco o dinheiro em espécie. Não conta como entrada nem saída, só muda a conta.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {select("fromAccountId", "De")}
        {select("toAccountId", "Para")}
        <Field id="transfer-date" label="Data">
          <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
        </Field>
        <Field id="transfer-amount" label="Valor (R$)" hint="Ex.: 50,00">
          <input inputMode="decimal" className="text-right" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
        </Field>
      </div>
      {error && <p role="alert" className="alert alert-error alert-soft">{error}</p>}
      <div className="modal-action mt-2">
        <button type="submit" disabled={transfer.isPending}>{transfer.isPending ? "Transferindo…" : "Transferir"}</button>
      </div>
    </form>
  );
}

// Divide um lançamento em duas partes (ex.: parte paga com a verba, parte com as inscrições).
function SplitForm(props: {
  orgId: string;
  transaction: { id: string; description: string; amount: number; grantId: string | null };
  grantOptions: { value: string; label: string }[];
  onDone: () => Promise<unknown>;
  onCancel: () => void;
}) {
  const { orgId, transaction: t, grantOptions, onDone, onCancel } = props;
  const [error, setError] = useState<string | null>(null);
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
    onError: (e: Error) => setError(e.message),
  });

  const grantSelect = (value: string, set: (v: string) => void) => (
    <select value={value} onChange={(e) => set(e.target.value)}>{selectedValue}
      {grantOptions.map((o) => <option key={o.value} value={o.value}>{o.label === "—" ? "Sem verba" : o.label}</option>)}
    </select>
  );

  return (
    <div className="grid gap-3">
      <p className="text-sm">
        Dividir <strong>{t.description}</strong> ({formatBRL(t.amount)}) em duas partes. As duas mantêm data, conta, categoria, atividade e comprovantes.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`split-first-${t.id}`} label="Parte 1 (R$)" hint="Ex.: 120,00">
          <input inputMode="decimal" className="text-right" value={firstText} onChange={(e) => setFirstText(e.target.value)} />
        </Field>
        <Field id={`split-first-grant-${t.id}`} label="Verba da parte 1">
          {grantSelect(firstGrant, setFirstGrant)}
        </Field>
        <div className="grid content-start gap-1">
          <span className="text-sm font-semibold">Parte 2 (o que sobra)</span>
          <span className="py-2 tabular-nums">{second !== null && second > 0 ? formatBRL(second) : "—"}</span>
        </div>
        <Field id={`split-second-grant-${t.id}`} label="Verba da parte 2">
          {grantSelect(secondGrant, setSecondGrant)}
        </Field>
      </div>
      {error && <p role="alert" className="alert alert-error alert-soft">{error}</p>}
      <div className="modal-action mt-2">
        <button type="button" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn-primary" disabled={split.isPending} onClick={() => split.mutate()}>{split.isPending ? "Dividindo…" : "Dividir lançamento"}</button>
      </div>
    </div>
  );
}

// Ações menos usadas da linha num menu, para a tabela caber na tela. Popover: o menu fica por cima da página e não é cortado pela rolagem da tabela.
function RowActions(props: { id: string; description: string; items: { label: string; icon: LucideIcon; danger?: boolean; onClick: () => void }[] }) {
  const menuId = `acoes-${props.id}`;
  const anchor = `--acoes-${props.id}`;
  return (
    <>
      <button type="button" popoverTarget={menuId} aria-label={`Ações de ${props.description}`} className="btn-ghost h-8 min-h-0 px-2 font-normal whitespace-nowrap" style={{ anchorName: anchor } as CSSProperties}>
        Ações <ChevronDown aria-hidden className="size-4" />
      </button>
      <ul popover="auto" id={menuId} className="dropdown dropdown-end menu w-72 rounded-box border border-base-300 bg-base-100 p-2 text-base-content shadow" style={{ positionAnchor: anchor } as CSSProperties}>
        {props.items.map((item) => (
          <li key={item.label}>
            <button
              type="button"
              data-bare
              className={item.danger ? "text-error" : undefined}
              onClick={(e) => {
                (e.currentTarget.closest("[popover]") as HTMLElement).hidePopover();
                item.onClick();
              }}
            >
              <item.icon aria-hidden className="size-4" /> {item.label}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
