import {
  blankDraft,
  type CashFilters,
  type CustomCategory,
  cashPeriod,
  categoryValue,
  draftAfterCreate,
  type EntryDraft,
  type EntryField,
  type EntryInput,
  entryCategories,
  entryIssue,
  entryPolicy,
  entrySchema,
  formatAmount,
  formatBRL,
  formatDate,
  matchesFilters,
  monthNames,
  NONE,
  noFilters,
  parseBRL,
  plural,
  readCategoryValue,
  splitSchema,
  summarize,
  thisYear,
  today,
  toEntryInput,
  transferSchema,
} from "@sm/shared";
import { useMutation } from "@tanstack/react-query";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Handshake,
  Lock,
  LockOpen,
  type LucideIcon,
  Plus,
  Split,
  Trash2,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { api, ok } from "../app/api";
import { useOrgYear } from "../app/org-year";
import { useClosings, useEntries } from "../app/queries";
import { useAction } from "../app/use-action";
import { EmptyState } from "../components/EmptyState";
import { useFeedback } from "../components/Feedback";
import { Field, selectedValue } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { Stat, StatGrid } from "../components/StatGrid";
import { AttachmentsCell } from "./AttachmentsCell";
import { EditableCell, optionList } from "./EditableCell";
import { useCashLookups } from "./lookups";
import { useMediaQuery } from "./useMediaQuery";

// A classe table do daisyUI já põe as bordas; as células ficam sem espaçamento porque o editor ocupa a célula inteira.
const cellClass = "p-0 align-middle";
const headClass = "px-2";

// Fundo fraco pela direção: verde entrada, vermelho saída. Terceiros em cinza e transferência sem cor, porque não são entrada nem saída da sociedade.
const rowTint = (t: { thirdParty: boolean; transferId: string | null; direction: "in" | "out" }) =>
  t.thirdParty
    ? "bg-base-200 text-base-content/70"
    : t.transferId
      ? undefined
      : t.direction === "in"
        ? "bg-success/8"
        : "bg-error/8";

export function CashPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/caixa" });
  const { year } = useOrgYear();
  const search = useSearch({ from: "/authed/sociedades/$orgId/caixa" });
  // Mês de 1 a 12; null é o ano todo.
  // Abre no mês de hoje; num ano passado, em dezembro; num ano futuro, em janeiro.
  const thisMonth = today().slice(0, 7);
  const openingMonth = (y: number) => (y === thisYear() ? Number(thisMonth.slice(5, 7)) : y < thisYear() ? 12 : 1);
  const [month, setMonth] = useState<number | null>(search.mes ?? openingMonth(year));
  const [shownYear, setShownYear] = useState(year);
  if (shownYear !== year) {
    setShownYear(year);
    setMonth(openingMonth(year));
  }
  const monthAhead = month !== null && `${year}-${String(month).padStart(2, "0")}` > thisMonth;

  const book = useEntries(orgId, year);
  const {
    accounts,
    people,
    accountOptions,
    personOptions,
    activityOptions,
    grantOptions,
    customCategories,
    categoryChoices,
    categoryName,
    accountName,
    personName,
    activityName,
    grantName,
  } = useCashLookups(orgId, year);

  const [error, setError] = useState<string | null>(null);
  const [splitting, setSplitting] = useState<string | null>(null);
  // Edição em lote: os lançamentos marcados na tabela (só os que estão à vista contam).
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [transferring, setTransferring] = useState(false);
  const [filters, setFilters] = useState<CashFilters>(noFilters);
  // md do Tailwind: abaixo disso a tabela não cabe e o Caixa vira uma lista de cartões.
  const wide = useMediaQuery("(min-width: 768px)");
  const { toast } = useFeedback();
  const onError = (e: Error) => setError(e.message);
  const act = useAction(setError);
  const setClosed = (close: boolean) =>
    act.run({
      call: () =>
        close
          ? api.orgs[":orgId"].closings.$post({ param: { orgId }, json: { year, month: month! } })
          : api.orgs[":orgId"].closings[":year"][":month"].$delete({
              param: { orgId, year: String(year), month: String(month) },
            }),
      ok: close ? `${monthLabel} fechado. Os lançamentos dele não podem mais ser mudados.` : `${monthLabel} reaberto.`,
      confirm: close
        ? {
            title: `Conferiu ${monthLabel} com o extrato?`,
            message: `Fechar ${monthLabel}? Ninguém poderá lançar, alterar ou excluir lançamentos deste mês até ele ser reaberto.`,
            confirmLabel: "Fechar mês",
          }
        : { message: `Reabrir ${monthLabel}? A reabertura fica registrada no histórico.`, confirmLabel: "Reabrir mês" },
    });
  const closings = useClosings(orgId, year);
  const closedMonths = new Map((closings.data ?? []).map((c) => [c.month, c]));

  const update = useMutation({
    mutationFn: async ({ id, json }: { id: string; json: Partial<EntryInput> }) => {
      await ok(api.orgs[":orgId"].entries[":id"].$patch({ param: { orgId, id }, json }));
    },
    onSuccess: () => setError(null),
    onError,
  });

  // Validação por célula: só envia se o campo isolado for válido.
  const saveField = (id: string, json: Partial<EntryInput>) => {
    const parsed = entrySchema.partial().safeParse(json);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Valor inválido.");
    update.mutate({ id, json: parsed.data });
  };

  const header = (actions?: ReactNode) => (
    <PageHeader
      title="Caixa"
      description="Todas as entradas e saídas de dinheiro, numa tabela que funciona como uma planilha: clique numa célula para corrigir."
      actions={actions}
    />
  );
  if (book.isPending || accounts.isPending || people.isPending)
    return (
      <main>
        {header()}
        <Loading />
      </main>
    );
  if (book.isError)
    return (
      <main>
        {header()}
        <p role="alert" className="alert alert-error alert-soft">
          {book.error.message}
        </p>
      </main>
    );

  const period = cashPeriod(book.data, new Set(closedMonths.keys()), { year, month }, today());
  const filtering = Object.values(filters).some(Boolean);
  const shown = filtering ? period.rows.filter((t) => matchesFilters(t, filters)) : period.rows;
  const shownTotals = summarize(shown);
  const setFilter =
    <K extends keyof CashFilters>(key: K) =>
    (value: CashFilters[K]) =>
      setFilters((f) => ({ ...f, [key]: value }));
  // Um campo por coluna da tabela, todos no bloco "Filtrar lançamentos".
  const linkOptions = (options: { value: string; label: string }[], none: string) => [
    <option key="" value="">
      Todas
    </option>,
    <option key={NONE} value={NONE}>
      {none}
    </option>,
    ...options
      .filter((o) => o.value)
      .map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      )),
  ];
  const filterFields = {
    text: (
      <input
        type="search"
        aria-label="Filtrar pela descrição"
        placeholder="Buscar…"
        className="input-sm"
        value={filters.text}
        onChange={(e) => setFilter("text")(e.target.value)}
      />
    ),
    category: (
      <select
        aria-label="Filtrar pela categoria"
        className="select-sm"
        value={filters.category}
        onChange={(e) => setFilter("category")(e.target.value)}
      >
        {selectedValue}
        <option value="">Todas</option>
        {optionList(
          Object.entries(entryCategories).map(([value, c]) => ({
            value,
            label: c.label,
            group: c.direction === "in" ? "Entradas" : "Saídas",
          })),
        )}
      </select>
    ),
    direction: (
      <select
        aria-label="Filtrar entradas ou saídas"
        className="select-sm"
        value={filters.direction}
        onChange={(e) => setFilter("direction")(e.target.value as CashFilters["direction"])}
      >
        <option value="">Entradas e saídas</option>
        <option value="in">Só entradas</option>
        <option value="out">Só saídas</option>
      </select>
    ),
    account: (
      <select
        aria-label="Filtrar pela conta"
        className="select-sm"
        value={filters.account}
        onChange={(e) => setFilter("account")(e.target.value)}
      >
        {selectedValue}
        <option value="">Todas</option>
        {accountOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    ),
    person: (
      <select
        aria-label="Filtrar pela pessoa"
        className="select-sm"
        value={filters.person}
        onChange={(e) => setFilter("person")(e.target.value)}
      >
        {selectedValue}
        {linkOptions(personOptions, "Sem pessoa")}
      </select>
    ),
    activity: (
      <select
        aria-label="Filtrar pela atividade"
        className="select-sm"
        value={filters.activity}
        onChange={(e) => setFilter("activity")(e.target.value)}
      >
        {selectedValue}
        {linkOptions(activityOptions, "Sem atividade")}
      </select>
    ),
    grant: (
      <select
        aria-label="Filtrar pela verba"
        className="select-sm"
        value={filters.grant}
        onChange={(e) => setFilter("grant")(e.target.value)}
      >
        {selectedValue}
        {linkOptions(grantOptions, "Sem verba")}
      </select>
    ),
    receipt: (
      <select
        aria-label="Filtrar pelos comprovantes"
        className="select-sm"
        value={filters.receipt}
        onChange={(e) => setFilter("receipt")(e.target.value as CashFilters["receipt"])}
      >
        <option value="">Todos</option>
        <option value="with">Com comprovante</option>
        <option value="without">Sem comprovante</option>
      </select>
    ),
  };
  // Campos de cada lançamento, montados uma vez: a tabela (computador) e o cartão (celular) usam os mesmos.
  const rows = shown.map((t) => {
    const locked = period.isLocked(t.date);
    // Mesma regra da API: a origem diz o que o Caixa pode mudar (a ACI só muda na tela da ACI, etc.).
    const policy = entryPolicy(t.origin);
    const fixed = (field: EntryField) => locked || !policy.editable.includes(field);
    const actions = [
      ...(!locked && policy.canSplit
        ? [{ label: "Dividir em duas partes", icon: Split, onClick: () => setSplitting(t.id) }]
        : []),
      ...(fixed("thirdParty")
        ? []
        : [
            {
              label: t.thirdParty ? "Não é dinheiro de terceiros" : "Marcar como dinheiro de terceiros",
              icon: Handshake,
              onClick: () => saveField(t.id, { thirdParty: !t.thirdParty }),
            },
          ]),
      ...(!locked && policy.canDelete
        ? [
            {
              label: "Excluir",
              icon: Trash2,
              danger: true,
              onClick: () =>
                act.run({
                  call: () => api.orgs[":orgId"].entries[":id"].$delete({ param: { orgId, id: t.id } }),
                  ok: "Lançamento excluído. Ele continua no Histórico.",
                  confirm: {
                    message: t.transferId
                      ? `Excluir a transferência "${t.description}"? As duas pernas (saída e entrada) são excluídas juntas.`
                      : `Excluir "${t.description}"? Ele continua guardado no histórico.`,
                    confirmLabel: "Excluir",
                    danger: true,
                  },
                }),
            },
          ]
        : []),
    ];
    return {
      t,
      amount: (
        <EditableCell
          readOnly={fixed("amount")}
          label={`Valor de ${t.description}`}
          display={<span className="tabular-nums">{formatAmount(t.amount)}</span>}
          initial={formatAmount(t.amount)}
          align="right"
          onSave={(v) => {
            const amount = parseBRL(v);
            if (amount === null) return setError(`Valor inválido: "${v}".`);
            saveField(t.id, { amount });
          }}
        />
      ),
      date: (
        <EditableCell
          readOnly={fixed("date")}
          label={`Data de ${t.description}`}
          display={formatDate(t.date)}
          initial={t.date}
          input="date"
          onSave={(date) => saveField(t.id, { date })}
        />
      ),
      description: (
        <EditableCell
          readOnly={fixed("description")}
          label={`Descrição de ${t.description}`}
          display={
            <>
              {t.description}
              {t.thirdParty && (
                <span className="badge badge-sm badge-neutral badge-soft ml-2 align-middle">terceiros</span>
              )}
            </>
          }
          initial={t.description}
          onSave={(description) => saveField(t.id, { description })}
        />
      ),
      category: fixed("category") ? (
        <span className="block px-2 py-1">{categoryName(t.category, t.customCategoryId)}</span>
      ) : (
        <EditableCell
          label={`Categoria de ${t.description}`}
          display={categoryName(t.category, t.customCategoryId)}
          initial={categoryValue(t.category, t.customCategoryId)}
          // Só categorias do mesmo lado: trocar de categoria não vira saída em entrada.
          options={categoryChoices(t.direction)}
          onSave={(value) => {
            const choice = readCategoryValue(value, customCategories);
            if (!choice) return;
            // Escolher uma fixa solta a própria, mesmo quando a fixa é a base dela.
            saveField(
              t.id,
              choice.customCategoryId
                ? { customCategoryId: choice.customCategoryId }
                : { category: choice.category, customCategoryId: null },
            );
          }}
        />
      ),
      account: (
        <EditableCell
          readOnly={fixed("accountId")}
          label={`Conta de ${t.description}`}
          display={accountName.get(t.accountId) ?? "?"}
          initial={t.accountId}
          options={accountOptions}
          onSave={(accountId) => saveField(t.id, { accountId })}
        />
      ),
      person: t.transferId ? (
        <span className="block px-2 py-1">—</span>
      ) : (
        <EditableCell
          readOnly={fixed("personId")}
          label={`Pessoa de ${t.description}`}
          display={personName.get(t.personId ?? "") ?? "—"}
          initial={t.personId ?? ""}
          options={personOptions}
          onSave={(personId) => saveField(t.id, { personId: personId || null })}
        />
      ),
      activity: (
        <EditableCell
          readOnly={fixed("activityId")}
          label={`Atividade de ${t.description}`}
          display={activityName.get(t.activityId ?? "") ?? "—"}
          initial={t.activityId ?? ""}
          options={activityOptions}
          onSave={(activityId) => saveField(t.id, { activityId: activityId || null })}
        />
      ),
      grant: (
        <EditableCell
          readOnly={fixed("grantId")}
          label={`Verba de ${t.description}`}
          display={grantName.get(t.grantId ?? "") ?? "—"}
          initial={t.grantId ?? ""}
          options={grantOptions}
          onSave={(grantId) => saveField(t.id, { grantId: grantId || null })}
        />
      ),
      attachments: (
        <AttachmentsCell
          orgId={orgId}
          entryId={t.id}
          description={t.description}
          attachments={t.attachments}
          onChange={() => setError(null)}
          onError={setError}
        />
      ),
      actions: locked ? (
        <span className="badge badge-soft badge-warning whitespace-nowrap">
          <Lock aria-hidden className="size-3" /> Mês fechado
        </span>
      ) : actions.length ? (
        <RowActions id={t.id} description={t.description} items={actions} />
      ) : (
        <span className="text-xs whitespace-nowrap text-base-content/60">
          Muda na tela {t.origin === "aci" ? "ACI" : "de origem"}
        </span>
      ),
    };
  });
  const splitEntry = book.data.rows.find((t) => t.id === splitting);

  if (accountOptions.length === 0) {
    return (
      <main>
        {header()}
        <EmptyState
          icon={Wallet}
          action={
            <Link to="/sociedades/$orgId/contas" params={{ orgId }} className="btn btn-primary">
              <Plus aria-hidden className="size-4" /> Cadastrar conta
            </Link>
          }
        >
          <p>Antes de lançar, cadastre pelo menos uma conta (por exemplo, a conta do banco e o dinheiro em espécie).</p>
        </EmptyState>
      </main>
    );
  }

  const monthLabel = month === null ? String(year) : `${monthNames[month - 1]}/${year}`;
  const monthClosing = month === null ? undefined : closedMonths.get(month);

  return (
    <main>
      {header(
        <>
          {/* Principal: no celular é o único jeito de lançar (o "Lançar" da linha nova só existe na tabela do computador). */}
          <Link
            to="/sociedades/$orgId/caixa/lancamento-rapido"
            params={{ orgId }}
            className="btn btn-primary btn-sm min-h-10 font-medium"
          >
            <Zap aria-hidden className="size-4" /> Lançamento rápido
          </Link>
          {accountOptions.length > 1 && (
            <button type="button" onClick={() => setTransferring(true)}>
              <ArrowLeftRight aria-hidden className="size-4" /> Transferir entre contas
            </button>
          )}
          {month !== null && !monthClosing && !monthAhead && (
            <button type="button" disabled={act.isPending} onClick={() => setClosed(true)}>
              <Lock aria-hidden className="size-4" /> Fechar {monthNames[month - 1]}
            </button>
          )}
        </>,
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label htmlFor="cash-month" className="m-0">
          Período
        </label>
        <div className="join">
          <button
            type="button"
            className="join-item bg-base-100"
            aria-label="Mês anterior"
            disabled={month === null || month === 1}
            onClick={() => setMonth(month! - 1)}
          >
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          <select
            id="cash-month"
            className="join-item w-auto"
            value={month ?? ""}
            onChange={(e) => setMonth(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Ano todo</option>
            {monthNames.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="join-item bg-base-100"
            aria-label="Próximo mês"
            disabled={month === null || month === 12}
            onClick={() => setMonth(month! + 1)}
          >
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </div>
      </div>

      <div className="grid gap-4">
        {book.data.openingBalance === null && (
          <div role="note" className="alert alert-warning alert-soft">
            <span>O saldo inicial de {year} não foi cadastrado, então os saldos partem de zero.</span>
            <Link to="/sociedades/$orgId/parametros" params={{ orgId }} className="btn btn-sm">
              Cadastrar em Parâmetros do ano
            </Link>
          </div>
        )}

        <StatGrid>
          <Stat label="Saldo anterior" value={formatBRL(period.opening)} />
          <Stat label="Entradas" value={formatBRL(period.totals.income)} tone="text-success" />
          <Stat label="Saídas" value={formatBRL(period.totals.expense)} tone="text-error" />
          <Stat
            label="Resultado"
            value={formatBRL(period.totals.result)}
            tip="Entradas menos saídas do período, sem o dinheiro de terceiros."
          />
          <Stat
            label="Saldo final"
            value={formatBRL(period.closing)}
            tip="Quanto há nas contas no fim do período. Inclui o dinheiro de terceiros, por isso pode ser diferente do saldo anterior somado ao resultado."
          />
        </StatGrid>

        {error && (
          <p role="alert" className="alert alert-error alert-soft">
            {error}
          </p>
        )}

        {monthClosing && (
          <div role="status" className="alert alert-warning alert-soft">
            <Lock aria-hidden className="size-5" />
            <span>
              <strong>{monthLabel} está fechado</strong> desde{" "}
              {new Date(monthClosing.closedAt).toLocaleDateString("pt-BR")} ({monthClosing.closedBy}). Os lançamentos
              deste mês não podem ser criados, alterados nem excluídos.
            </span>
            <button type="button" disabled={act.isPending} onClick={() => setClosed(false)}>
              <LockOpen aria-hidden className="size-4" /> Reabrir mês
            </button>
          </div>
        )}

        {/* Bloco único acima da tabela: dentro do cabeçalho as colunas estreitas espremiam os campos. */}
        <details className="collapse collapse-arrow border border-base-300 bg-base-100" open={filtering || undefined}>
          <summary className="collapse-title font-semibold">
            <Filter aria-hidden className="mr-1 inline size-4" /> Filtrar lançamentos{filtering && " (filtro ativo)"}
          </summary>
          <div className="collapse-content grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field id="filter-text" label="Descrição">
              {filterFields.text}
            </Field>
            <Field id="filter-direction" label="Entrada ou saída">
              {filterFields.direction}
            </Field>
            <Field id="filter-category" label="Categoria">
              {filterFields.category}
            </Field>
            <Field id="filter-account" label="Conta">
              {filterFields.account}
            </Field>
            <Field id="filter-person" label="Pessoa">
              {filterFields.person}
            </Field>
            <Field id="filter-activity" label="Atividade">
              {filterFields.activity}
            </Field>
            <Field id="filter-grant" label="Verba">
              {filterFields.grant}
            </Field>
            <Field id="filter-receipt" label="Comprovantes">
              {filterFields.receipt}
            </Field>
          </div>
        </details>

        {filtering && (
          <p
            role="status"
            className="alert alert-info alert-soft flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content"
          >
            <span>
              <strong>Filtro ativo:</strong> {shown.length} de {period.rows.length} lançamentos do período · Entradas{" "}
              {formatBRL(shownTotals.income)} · Saídas {formatBRL(shownTotals.expense)}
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
                        <div
                          className={`flex shrink-0 items-center font-semibold ${r.t.transferId ? "" : r.t.direction === "in" ? "text-success" : "text-error"}`}
                        >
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
                        <dd className="px-2 py-1 tabular-nums">{formatBRL(r.t.balance)}</dd>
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
            {!period.closed && (
              <Link to="/sociedades/$orgId/caixa/lancamento-rapido" params={{ orgId }} className="btn btn-primary">
                <Plus aria-hidden className="size-4" /> Novo lançamento
              </Link>
            )}
          </>
        ) : (
          /* relative: o texto sr-only das células, posicionado em absoluto, fica preso a esta caixa e não alarga a página. */
          <>
            {rows.some((r) => selected.has(r.t.id)) && (
              <BulkEdit
                orgId={orgId}
                ids={rows.filter((r) => selected.has(r.t.id)).map((r) => r.t.id)}
                activityOptions={activityOptions}
                grantOptions={grantOptions}
                categoryChoices={categoryChoices()}
                customCategories={customCategories}
                onDone={(n) => {
                  setSelected(new Set());
                  setError(null);
                  toast(`${plural(n, "lançamento alterado", "lançamentos alterados")}.`);
                }}
                onClear={() => setSelected(new Set())}
                onError={setError}
              />
            )}
            <div className="relative max-h-[75vh] overflow-auto rounded-box border border-base-300 bg-base-100">
              <table className="table table-sm table-pin-rows w-full min-w-[72rem]">
                <thead>
                  <tr>
                    <th scope="col" className={`${headClass} w-px`}>
                      <input
                        type="checkbox"
                        className="checkbox checkbox-sm"
                        aria-label="Marcar todos os lançamentos à vista"
                        checked={rows.length > 0 && rows.every((r) => selected.has(r.t.id))}
                        onChange={(e) => setSelected(new Set(e.target.checked ? rows.map((r) => r.t.id) : []))}
                      />
                    </th>
                    {/* w-px: a coluna fica do tamanho do conteúdo e a sobra de largura vai para a descrição. */}
                    <th scope="col" className={`${headClass} w-px`}>
                      Data
                    </th>
                    <th scope="col" className={`${headClass} min-w-48`}>
                      Descrição
                    </th>
                    <th scope="col" className={`${headClass} min-w-48`}>
                      Categoria
                    </th>
                    <th scope="col" className={`${headClass} w-px text-right`}>
                      Entrada
                    </th>
                    <th scope="col" className={`${headClass} w-px text-right`}>
                      Saída
                    </th>
                    <th scope="col" className={`${headClass} min-w-32`}>
                      Conta
                    </th>
                    <th scope="col" className={headClass}>
                      Pessoa
                    </th>
                    <th scope="col" className={headClass}>
                      Atividade
                    </th>
                    <th scope="col" className={headClass}>
                      Verba
                    </th>
                    <th scope="col" className={`${headClass} w-px text-right`}>
                      Saldo
                    </th>
                    <th scope="col" className={headClass}>
                      Comprovantes
                    </th>
                    <th scope="col" className={`${headClass} w-px`}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.t.id} className={rowTint(r.t)}>
                      <td className={`${cellClass} px-2`}>
                        <input
                          type="checkbox"
                          className="checkbox checkbox-sm"
                          aria-label={`Marcar ${r.t.description} para editar em lote`}
                          checked={selected.has(r.t.id)}
                          onChange={(e) => {
                            const next = new Set(selected);
                            if (e.target.checked) next.add(r.t.id);
                            else next.delete(r.t.id);
                            setSelected(next);
                          }}
                        />
                      </td>
                      <td className={cellClass}>{r.date}</td>
                      <td className={cellClass}>{r.description}</td>
                      <td className={cellClass}>{r.category}</td>
                      <td className={cellClass}>{r.t.direction === "in" ? r.amount : null}</td>
                      <td className={cellClass}>{r.t.direction === "out" ? r.amount : null}</td>
                      <td className={cellClass}>{r.account}</td>
                      <td className={cellClass}>{r.person}</td>
                      <td className={cellClass}>{r.activity}</td>
                      <td className={cellClass}>{r.grant}</td>
                      <td className={`${cellClass} px-2 text-right tabular-nums`}>{formatAmount(r.t.balance)}</td>
                      <td className={cellClass}>{r.attachments}</td>
                      <td className={`${cellClass} px-2`}>{r.actions}</td>
                    </tr>
                  ))}
                  {!period.closed && (
                    <NewRow
                      // Outro período, outra data sugerida: a linha nova recomeça.
                      key={month ?? 0}
                      orgId={orgId}
                      accountOptions={accountOptions}
                      personOptions={personOptions}
                      activityOptions={activityOptions}
                      grantOptions={grantOptions}
                      categoryChoices={categoryChoices()}
                      customCategories={customCategories}
                      defaultDate={period.newEntryDate}
                      onCreated={() => setError(null)}
                      onError={setError}
                    />
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="grid gap-1 text-sm text-base-content/70">
          {period.rows.length > 0 && shown.length === 0 && <p>Nenhum lançamento do período passa nos filtros.</p>}
          {period.rows.length === 0 && (
            <p>
              {monthClosing
                ? "Nenhum lançamento neste mês."
                : `Nenhum lançamento neste período. ${wide ? "Use a linha em branco para lançar." : 'Toque em "Novo lançamento" para lançar.'}`}
            </p>
          )}
          <p>
            Mensalidades e anuidades são registradas em{" "}
            <Link to="/sociedades/$orgId/contribuicoes" params={{ orgId }}>
              Contribuições
            </Link>{" "}
            e aparecem aqui automaticamente.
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
              setError(null);
            }}
          />
        </FormDialog>
      )}

      <FormDialog title="Dividir lançamento" open={!!splitEntry} onClose={() => setSplitting(null)}>
        {splitEntry && (
          <SplitForm
            orgId={orgId}
            entry={splitEntry}
            grantOptions={grantOptions}
            onDone={async () => {
              setSplitting(null);
              toast("Lançamento dividido em duas partes.");
              setError(null);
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
  categoryChoices: { value: string; label: string; group?: string }[];
  customCategories: CustomCategory[];
  defaultDate: string;
  onCreated: () => void;
  onError: (message: string) => void;
}) {
  const { orgId, accountOptions, personOptions, activityOptions, grantOptions, defaultDate, onCreated, onError } =
    props;
  const [draft, setDraft] = useState<EntryDraft>(() =>
    blankDraft({ date: defaultDate, accountId: accountOptions[0]!.value }),
  );
  const firstField = useRef<HTMLInputElement>(null);

  const create = useMutation({
    mutationFn: async (json: EntryInput) => {
      await ok(api.orgs[":orgId"].entries.$post({ param: { orgId }, json }));
    },
    onSuccess: async () => {
      setDraft(draftAfterCreate(draft));
      onCreated();
      firstField.current?.focus();
    },
    onError: (e: Error) => onError(e.message),
  });

  const submit = () => {
    const r = toEntryInput(draft);
    if ("error" in r) return onError(r.error);
    create.mutate(r.input);
  };
  const onKey = (e: KeyboardEvent) => {
    // Enter numa opção da lista aberta só escolhe a opção; não lança.
    if (e.key === "Enter" && e.target === e.currentTarget) {
      e.preventDefault();
      submit();
    }
  };
  const set =
    <K extends keyof EntryDraft>(key: K) =>
    (value: EntryDraft[K]) =>
      setDraft({ ...draft, [key]: value });
  const direction = entryCategories[draft.category].direction;
  const amountInput = (
    <input
      aria-label="Valor do novo lançamento"
      inputMode="decimal"
      placeholder="0,00"
      className="input-sm w-28 text-right"
      value={draft.amount}
      onChange={(e) => set("amount")(e.target.value)}
      onKeyDown={onKey}
    />
  );

  return (
    <tr className="bg-primary/5">
      <td className={cellClass} />
      <td className={`${cellClass} p-1`}>
        <input
          aria-label="Data do novo lançamento"
          type="date"
          className="input-sm w-26"
          value={draft.date}
          onChange={(e) => set("date")(e.target.value)}
          onKeyDown={onKey}
        />
      </td>
      <td className={`${cellClass} p-1`}>
        <input
          ref={firstField}
          aria-label="Descrição do novo lançamento"
          placeholder="Novo lançamento…"
          className="input-sm"
          value={draft.description}
          onChange={(e) => set("description")(e.target.value)}
          onKeyDown={onKey}
        />
      </td>
      <td className={`${cellClass} p-1`}>
        <select
          aria-label="Categoria do novo lançamento"
          className="select-sm"
          value={categoryValue(draft.category, draft.customCategoryId)}
          onChange={(e) => {
            const choice = readCategoryValue(e.target.value, props.customCategories);
            if (choice) setDraft({ ...draft, ...choice });
          }}
          onKeyDown={onKey}
        >
          {optionList(props.categoryChoices)}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>{direction === "in" ? amountInput : null}</td>
      <td className={`${cellClass} p-1`}>{direction === "out" ? amountInput : null}</td>
      <td className={`${cellClass} p-1`}>
        <select
          aria-label="Conta do novo lançamento"
          className="select-sm"
          value={draft.accountId}
          onChange={(e) => set("accountId")(e.target.value)}
          onKeyDown={onKey}
        >
          {accountOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select
          aria-label="Pessoa do novo lançamento"
          className="select-sm"
          value={draft.personId}
          onChange={(e) => set("personId")(e.target.value)}
          onKeyDown={onKey}
        >
          {selectedValue}
          {personOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select
          aria-label="Atividade do novo lançamento"
          className="select-sm"
          value={draft.activityId}
          onChange={(e) => set("activityId")(e.target.value)}
          onKeyDown={onKey}
        >
          {selectedValue}
          {activityOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </td>
      <td className={`${cellClass} p-1`}>
        <select
          aria-label="Verba do novo lançamento"
          className="select-sm"
          value={draft.grantId}
          onChange={(e) => set("grantId")(e.target.value)}
          onKeyDown={onKey}
        >
          {selectedValue}
          {grantOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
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

function TransferForm(props: {
  orgId: string;
  accountOptions: { value: string; label: string }[];
  onDone: () => Promise<unknown>;
}) {
  const { orgId, accountOptions, onDone } = props;
  const [draft, setDraft] = useState({
    date: today(),
    fromAccountId: accountOptions[0]!.value,
    toAccountId: accountOptions[1]!.value,
    amount: "",
  });
  // O erro aparece dentro da janela: o aviso da página fica escondido atrás dela.
  const [error, setError] = useState<string | null>(null);

  const transfer = useMutation({
    mutationFn: async (json: ReturnType<typeof transferSchema.parse>) => {
      await ok(api.orgs[":orgId"].entries.transfer.$post({ param: { orgId }, json }));
    },
    onSuccess: onDone,
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = transferSchema.safeParse({ ...draft, amount: parseBRL(draft.amount) });
    if (!parsed.success) return setError(entryIssue(parsed.error));
    setError(null);
    transfer.mutate(parsed.data);
  }

  const select = (key: "fromAccountId" | "toAccountId", label: string) => (
    <Field id={`transfer-${key}`} label={label}>
      <select value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
        {accountOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <form onSubmit={submit} className="grid gap-3">
      <p className="text-sm text-base-content/70">
        Ex.: depositar no banco o dinheiro em espécie. Não conta como entrada nem saída, só muda a conta.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {select("fromAccountId", "De")}
        {select("toAccountId", "Para")}
        <Field id="transfer-date" label="Data">
          <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
        </Field>
        <Field id="transfer-amount" label="Valor (R$)" hint="Ex.: 50,00">
          <input
            inputMode="decimal"
            className="text-right"
            value={draft.amount}
            onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
          />
        </Field>
      </div>
      {error && (
        <p role="alert" className="alert alert-error alert-soft">
          {error}
        </p>
      )}
      <div className="modal-action mt-2">
        <button type="submit" disabled={transfer.isPending}>
          {transfer.isPending ? "Transferindo…" : "Transferir"}
        </button>
      </div>
    </form>
  );
}

// Divide um lançamento em duas partes (ex.: parte paga com a verba, parte com as inscrições).
function SplitForm(props: {
  orgId: string;
  entry: { id: string; description: string; amount: number; grantId: string | null };
  grantOptions: { value: string; label: string }[];
  onDone: () => Promise<unknown>;
  onCancel: () => void;
}) {
  const { orgId, entry: t, grantOptions, onDone, onCancel } = props;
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
      if (!parsed.success)
        throw new Error(`Informe um valor entre R$ 0,01 e ${formatBRL(t.amount - 1)} para a primeira parte.`);
      await ok(api.orgs[":orgId"].entries[":id"].split.$post({ param: { orgId, id: t.id }, json: parsed.data }));
    },
    onSuccess: onDone,
    onError: (e: Error) => setError(e.message),
  });

  const grantSelect = (value: string, set: (v: string) => void) => (
    <select value={value} onChange={(e) => set(e.target.value)}>
      {selectedValue}
      {grantOptions.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label === "—" ? "Sem verba" : o.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="grid gap-3">
      <p className="text-sm">
        Dividir <strong>{t.description}</strong> ({formatBRL(t.amount)}) em duas partes. As duas mantêm data, conta,
        categoria, atividade e comprovantes.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`split-first-${t.id}`} label="Parte 1 (R$)" hint="Ex.: 120,00">
          <input
            inputMode="decimal"
            className="text-right"
            value={firstText}
            onChange={(e) => setFirstText(e.target.value)}
          />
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
      {error && (
        <p role="alert" className="alert alert-error alert-soft">
          {error}
        </p>
      )}
      <div className="modal-action mt-2">
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="btn-primary" disabled={split.isPending} onClick={() => split.mutate()}>
          {split.isPending ? "Dividindo…" : "Dividir lançamento"}
        </button>
      </div>
    </div>
  );
}

// Ações menos usadas da linha num menu, para a tabela caber na tela. Popover: o menu fica por cima da página e não é cortado pela rolagem da tabela.
function RowActions(props: {
  id: string;
  description: string;
  items: { label: string; icon: LucideIcon; danger?: boolean; onClick: () => void }[];
}) {
  const menuId = `acoes-${props.id}`;
  const anchor = `--acoes-${props.id}`;
  return (
    <>
      <button
        type="button"
        popoverTarget={menuId}
        aria-label={`Ações de ${props.description}`}
        className="btn-ghost h-8 min-h-0 px-2 font-normal whitespace-nowrap"
        style={{ anchorName: anchor } as CSSProperties}
      >
        Ações <ChevronDown aria-hidden className="size-4" />
      </button>
      <ul
        popover="auto"
        id={menuId}
        className="dropdown dropdown-end menu w-72 rounded-box border border-base-300 bg-base-100 p-2 text-base-content shadow"
        style={{ positionAnchor: anchor } as CSSProperties}
      >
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

/** Mesma mudança nos lançamentos marcados: atividade, verba ou categoria. A API aplica tudo ou nada. */
function BulkEdit(props: {
  orgId: string;
  ids: string[];
  activityOptions: { value: string; label: string }[];
  grantOptions: { value: string; label: string }[];
  categoryChoices: { value: string; label: string; group?: string }[];
  customCategories: CustomCategory[];
  onDone: (count: number) => void;
  onClear: () => void;
  onError: (message: string) => void;
}) {
  const { orgId, ids } = props;
  // "keep" = não mexer; "" = tirar a ligação.
  const [activityId, setActivityId] = useState("keep");
  const [grantId, setGrantId] = useState("keep");
  const [category, setCategory] = useState("keep");
  const choice = category === "keep" ? null : readCategoryValue(category, props.customCategories);
  const changes = {
    ...(activityId === "keep" ? {} : { activityId: activityId || null }),
    ...(grantId === "keep" ? {} : { grantId: grantId || null }),
    ...(!choice
      ? {}
      : choice.customCategoryId
        ? { customCategoryId: choice.customCategoryId }
        : { category: choice.category, customCategoryId: null }),
  };
  const apply = useMutation({
    mutationFn: async () => ok(api.orgs[":orgId"].entries.bulk.$post({ param: { orgId }, json: { ids, changes } })),
    onSuccess: () => props.onDone(ids.length),
    onError: (e: Error) => props.onError(e.message),
  });
  const select = (
    label: string,
    value: string,
    set: (v: string) => void,
    options: { value: string; label: string }[],
  ) => (
    <label className="mt-0 grid gap-1 text-sm">
      {label}
      <select className="select-sm" value={value} onChange={(e) => set(e.target.value)}>
        <option value="keep">Não mudar</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.value ? o.label : "Nenhuma (tirar)"}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section
      aria-label="Editar em lote"
      className="alert alert-info alert-soft flex flex-wrap items-end gap-3 text-base-content"
    >
      <p className="m-0 basis-full text-sm">
        <strong>{plural(ids.length, "lançamento marcado", "lançamentos marcados")}.</strong> A mudança vale para todos
        ou para nenhum: se um estiver num mês fechado ou não puder mudar, nada muda.
      </p>
      {select("Atividade", activityId, setActivityId, props.activityOptions)}
      {select("Verba", grantId, setGrantId, props.grantOptions)}
      {select("Categoria", category, setCategory, props.categoryChoices)}
      <button
        type="button"
        className="btn-primary btn-sm"
        disabled={apply.isPending || Object.keys(changes).length === 0}
        onClick={() => apply.mutate()}
      >
        Aplicar aos marcados
      </button>
      <button type="button" className="btn-ghost btn-sm" onClick={props.onClear}>
        Desmarcar
      </button>
    </section>
  );
}
