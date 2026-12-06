import {
  ANNUAL_PERIOD,
  type FeeEngagement,
  type FeeModel,
  type FeePaymentInput,
  type FeePeriodState,
  feeEngagementLabels,
  feePaymentSchema,
  feePeriods,
  formatBRL,
  formatDate,
  parseBRL,
  periodLabel,
  suggestedFee,
  today,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { Check, HandCoins, Plus, Users, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api, apiError, ok } from "../app/api";
import { useOrgYear } from "../app/org-year";
import { useAccounts } from "../app/queries";
import { EmptyState } from "../components/EmptyState";
import { useFeedback } from "../components/Feedback";
import { Field, selectedValue } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { Stat, StatGrid } from "../components/StatGrid";
import { useFeeGrid } from "./fee-grid";

const engagementOrder: FeeEngagement[] = ["full", "regular", "partial", "none"];
const titles: Record<FeeModel, string> = { monthly: "Mensalidades", annual: "Anuidades", none: "Contribuições" };

export function MonthlyFeesPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/contribuicoes" });
  const { year } = useOrgYear();
  const search = useSearch({ from: "/authed/sociedades/$orgId/contribuicoes" });
  const [payingFor, setPayingFor] = useState<string | null>(search.pagar ?? null);
  const [viewing, setViewing] = useState<string | null>(null);

  const grid = useFeeGrid(orgId, year);

  const title = titles[grid.data?.feeModel ?? "monthly"];
  const paying = grid.data?.rows.find((r) => r.personId === payingFor);

  return (
    <main>
      <PageHeader
        title={title}
        description={`Quem já pagou e quem está em aberto em ${year}. Cada pagamento registrado aqui vira uma entrada no Caixa.`}
      />

      {grid.isPending && <Loading />}
      {grid.isError && (
        <p role="alert" className="alert alert-error alert-soft">
          {grid.error.message}
        </p>
      )}
      {grid.data?.feeModel === "none" && (
        <EmptyState
          icon={HandCoins}
          action={
            <Link to="/sociedades/$orgId/parametros" params={{ orgId }} className="btn">
              Ajustar em Parâmetros do ano
            </Link>
          }
        >
          <p>
            Em {year}, a sociedade não cobra contribuição dos sócios. Para mudar, ajuste a contribuição em Parâmetros do
            ano.
          </p>
        </EmptyState>
      )}
      {grid.data && grid.data.feeModel !== "none" && (
        <div className="grid gap-4">
          {grid.data.feeModel === "monthly" && grid.data.fee === null && (
            <div role="note" className="alert alert-warning alert-soft">
              <span>O valor da mensalidade de {year} não foi cadastrado. Cadastre para o valor ser sugerido.</span>
              <Link to="/sociedades/$orgId/parametros" params={{ orgId }} className="btn btn-sm">
                Cadastrar em Parâmetros do ano
              </Link>
            </div>
          )}

          <StatGrid>
            <Stat label={`Arrecadado em ${year}`} value={formatBRL(grid.data.collected)} />
            {engagementOrder.map((e) => (
              <Stat
                key={e}
                label={feeEngagementLabels[e]}
                value={`${grid.data.summary[e]} ${grid.data.summary[e] === 1 ? "sócio" : "sócios"}`}
              />
            ))}
          </StatGrid>

          {grid.data.rows.length === 0 ? (
            <EmptyState
              icon={Users}
              action={
                <Link to="/sociedades/$orgId/pessoas" params={{ orgId }} className="btn btn-primary">
                  Ir para Pessoas
                </Link>
              }
            >
              <p>Nenhum sócio ativo em {year}. Cadastre e arrole os sócios em Pessoas.</p>
            </EmptyState>
          ) : (
            // relative: o texto sr-only das células fica preso a esta caixa. Altura limitada para o cabeçalho ficar fixo ao rolar.
            <div className="relative max-h-[75vh] overflow-auto rounded-box border border-base-300 bg-base-100">
              <table className="table table-sm table-pin-rows w-full min-w-[56rem]">
                {/* z-20: o table-pin-rows deixa o cabeçalho em z-index 1, abaixo dos nomes fixos (z-10), que passariam por cima ao rolar. */}
                <thead className="z-20">
                  <tr>
                    {/* Primeira coluna fixa à mão: o table-pin-cols do daisyUI fixaria todo <th>, inclusive os meses. */}
                    <th scope="col" className="sticky left-0 z-20 bg-base-100">
                      Sócio
                    </th>
                    {feePeriods(grid.data.feeModel).map((m) => (
                      <th key={m} scope="col" className="px-1 text-center capitalize">
                        {periodName(m, year)}
                      </th>
                    ))}
                    <th scope="col">Pagos</th>
                    <th scope="col">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {grid.data.rows.map((r) => (
                    <tr key={r.personId}>
                      <th scope="row" className="sticky left-0 z-10 bg-base-100 font-normal">
                        <Link to="/sociedades/$orgId/pessoas/$personId" params={{ orgId, personId: r.personId }}>
                          {r.fullName}
                        </Link>
                      </th>
                      {r.periods.map(({ period: m, state: s, entryId: paidBy }) => {
                        const state = cellOf[s];
                        return (
                          <td key={m} className={`px-1 text-center ${state.cls}`}>
                            {paidBy ? (
                              // O ✓ abre o pagamento, para conferir ou desfazer.
                              <button
                                type="button"
                                data-bare
                                aria-haspopup="dialog"
                                className="inline-flex cursor-pointer rounded-field border-0 bg-transparent p-1 text-success hover:bg-success/10"
                                onClick={() => {
                                  setPayingFor(null);
                                  setViewing(paidBy);
                                }}
                                aria-label={`${r.fullName}, ${periodName(m, year)}: pago. Ver pagamento`}
                              >
                                <Check aria-hidden className="size-4" />
                              </button>
                            ) : (
                              <>
                                {state.mark === "✗" ? (
                                  <X aria-hidden className="mx-auto size-4" />
                                ) : (
                                  <span aria-hidden="true">{state.mark}</span>
                                )}
                                <span className="sr-only">{`${periodName(m, year)}: ${state.text}`}</span>
                              </>
                            )}
                          </td>
                        );
                      })}
                      <td>
                        <span
                          className={`badge badge-soft tabular-nums ${r.paidDue >= r.due ? "badge-success" : "badge-error"}`}
                        >
                          {r.paidDue}/{r.due}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => {
                            setViewing(null);
                            setPayingFor(r.personId);
                          }}
                          aria-label={`Registrar pagamento de ${r.fullName}`}
                        >
                          <Plus aria-hidden className="size-4" /> Registrar pagamento
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <FormDialog
            title={`Pagamento de ${paying?.fullName ?? ""}`}
            open={!!paying}
            onClose={() => setPayingFor(null)}
          >
            {payingFor && (
              <PaymentForm
                key={payingFor}
                orgId={orgId}
                year={year}
                personId={payingFor}
                grid={grid.data}
                onDone={() => setPayingFor(null)}
              />
            )}
          </FormDialog>
          <FormDialog title="Pagamento registrado" open={!!viewing} onClose={() => setViewing(null)}>
            {viewing && <PaymentDetail key={viewing} orgId={orgId} entryId={viewing} onDone={() => setViewing(null)} />}
          </FormDialog>
        </div>
      )}
    </main>
  );
}

function PaymentDetail({ orgId, entryId, onDone }: { orgId: string; entryId: string; onDone: () => void }) {
  const { confirm: ask, toast } = useFeedback();
  const { setYear } = useOrgYear();
  const queryClient = useQueryClient();
  const payment = useQuery({
    queryKey: ["orgs", orgId, "monthly-fees", "payment", entryId],
    queryFn: async () => {
      return ok(api.orgs[":orgId"]["monthly-fees"].payments[":id"].$get({ param: { orgId, id: entryId } }));
    },
  });
  // Desfazer = excluir o lançamento no Caixa; os meses ficam livres para registrar de novo.
  const undo = useMutation({
    mutationFn: async () => {
      await ok(api.orgs[":orgId"].entries[":id"].$delete({ param: { orgId, id: entryId } }));
    },
    onSuccess: () => {
      // Fecha antes de atualizar: o pagamento não existe mais e a consulta dele daria 404.
      onDone();
      toast("Pagamento desfeito. Os meses voltaram a ficar em aberto.");
      queryClient.removeQueries({ queryKey: ["orgs", orgId, "monthly-fees", "payment", entryId] });
    },
  });

  const p = payment.data;
  const byPerson = Map.groupBy(p?.coverages ?? [], (cv) => cv.fullName);
  return (
    <div className="grid gap-3">
      {payment.isPending && <Loading />}
      {payment.isError && (
        <p role="alert" className="alert alert-error alert-soft">
          {payment.error.message}
        </p>
      )}
      {p && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-base-content/70">Data</dt>
            <dd>{formatDate(p.date)}</dd>
            <dt className="text-base-content/70">Conta</dt>
            <dd>{p.accountName}</dd>
            <dt className="text-base-content/70">Valor</dt>
            <dd className="tabular-nums">{formatBRL(p.amount)}</dd>
            <dt className="text-base-content/70">Descrição</dt>
            <dd>{p.description}</dd>
            <dt className="text-base-content/70">Cobre</dt>
            <dd>
              <ul>
                {[...byPerson].map(([name, cvs]) => (
                  <li key={name}>
                    {name}: {cvs.map((cv) => periodLabel(cv.month, cv.year)).join(", ")}
                  </li>
                ))}
              </ul>
            </dd>
          </dl>
          <p className="text-sm text-base-content/70">
            Algo errado (mês, pessoa, valor)? Desfaça e registre de novo. O lançamento sai do Caixa, os meses voltam a
            ficar em aberto e o histórico guarda o que foi desfeito.
          </p>
          {undo.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {undo.error.message}
            </p>
          )}
          <div className="modal-action mt-2 justify-between">
            <button
              type="button"
              className="btn-error btn-outline"
              disabled={undo.isPending}
              onClick={() =>
                void ask({
                  message: `Desfazer o pagamento de ${formatBRL(p.amount)} de ${formatDate(p.date)}? O lançamento sai do Caixa e os meses voltam a ficar em aberto.`,
                  confirmLabel: "Desfazer pagamento",
                  danger: true,
                }).then((ok) => ok && undo.mutate())
              }
            >
              {undo.isPending ? "Desfazendo…" : "Desfazer pagamento"}
            </button>
            <span className="flex gap-2">
              {/* O ano do Caixa é o do topo: um pagamento de janeiro que cobre dezembro do ano anterior está no Caixa do ano do pagamento. */}
              <Link
                to="/sociedades/$orgId/caixa"
                params={{ orgId }}
                search={{ mes: Number(p.date.slice(5, 7)) }}
                onClick={() => setYear(Number(p.date.slice(0, 4)))}
                className="btn btn-sm"
              >
                Ver no Caixa
              </Link>
              <button type="button" onClick={onDone}>
                Fechar
              </button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}

type GridData = {
  feeModel: FeeModel;
  fee: number | null;
  rows: { personId: string; fullName: string; open: number[]; periods: { period: number; state: FeePeriodState }[] }[];
};

// Estado de cada Período vem pronto da API; aqui só a marca e o texto da célula.
const cellOf: Record<FeePeriodState, { mark: string; text: string; cls: string }> = {
  paid: { mark: "✓", text: "pago", cls: "text-success" },
  not_member: { mark: "–", text: "não era sócio ativo", cls: "text-base-content/50" },
  overdue: { mark: "✗", text: "vencido sem pagamento", cls: "font-bold text-error" },
  upcoming: { mark: "", text: "a vencer", cls: "" },
};
// Na grade, a anuidade leva o ano ("anuidade 2026"); os meses, não ("jan").
const periodName = (period: number, year: number) => periodLabel(period, period === ANNUAL_PERIOD ? year : undefined);
const openPeriods = (g: GridData, id: string) => g.rows.find((r) => r.personId === id)?.open ?? [];

function PaymentForm(props: { orgId: string; year: number; personId: string; grid: GridData; onDone: () => void }) {
  const { orgId, year, personId, grid, onDone } = props;
  const { toast } = useFeedback();
  const person = grid.rows.find((r) => r.personId === personId)!;
  const open = (id: string) => openPeriods(grid, id);
  const annual = grid.feeModel === "annual";
  // Um mesmo pagamento pode cobrir períodos de outro ano (ex.: dezembro e janeiro no mesmo PIX).
  const [otherYear, setOtherYear] = useState<number | null>(null);
  const [otherMonths, setOtherMonths] = useState<number[]>([]);
  const other = useFeeGrid(orgId, otherYear ?? year, otherYear !== null);
  const otherGrid = otherYear !== null ? other.data : undefined;

  const [partner, setPartner] = useState("");
  const [months, setMonths] = useState<number[]>(() =>
    annual ? [ANNUAL_PERIOD] : person.periods.filter((p) => p.state === "overdue").map((p) => p.period),
  );
  const [date, setDate] = useState(today());
  const [accountId, setAccountId] = useState("");
  const [amountText, setAmountText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const accounts = useAccounts(orgId);

  const payers = partner ? [personId, partner] : [personId];
  // Mês só pode ser marcado se estiver em aberto para todos os pagantes.
  const selectable = (m: number) => payers.every((id) => open(id).includes(m));
  const chosen = months.filter(selectable);
  const otherSelectable = (m: number) => !!otherGrid && payers.every((id) => openPeriods(otherGrid, id).includes(m));
  const otherChosen = otherMonths.filter(otherSelectable);
  const suggested =
    suggestedFee(grid.fee, chosen.length, payers.length) +
    (otherGrid ? suggestedFee(otherGrid.fee, otherChosen.length, payers.length) : 0);
  const amountShown = amountText ?? (suggested ? formatBRL(suggested).replace(/R\$\s?/, "") : "");

  const pay = useMutation({
    mutationFn: async (json: FeePaymentInput) => {
      const res = await api.orgs[":orgId"]["monthly-fees"].$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: async () => {
      onDone();
      toast(`Pagamento de ${person.fullName} registrado. Ele já aparece no Caixa.`);
    },
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = feePaymentSchema.safeParse({
      date,
      accountId: accountId || accounts.data?.[0]?.id,
      amount: parseBRL(amountShown),
      year,
      coverages: [
        ...(chosen.length ? payers.map((id) => ({ personId: id, months: chosen })) : []),
        ...(otherYear !== null && otherChosen.length
          ? payers.map((id) => ({ personId: id, year: otherYear, months: otherChosen }))
          : []),
      ],
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(
        issue?.path[0] === "amount" ? "Informe o valor pago (ex.: 20,00)." : (issue?.message ?? "Dados inválidos."),
      );
    }
    setError(null);
    pay.mutate(parsed.data);
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <Field id="partner" label="Pago junto com (opcional)">
        <select value={partner} onChange={(e) => setPartner(e.target.value)}>
          {selectedValue}
          <option value="">Ninguém</option>
          {grid.rows
            .filter((r) => r.personId !== personId)
            .map((r) => (
              <option key={r.personId} value={r.personId}>
                {r.fullName}
              </option>
            ))}
        </select>
      </Field>

      {annual ? (
        <p className="text-sm">
          Anuidade de {year}
          {chosen.length === 0 ? " (já paga por alguém escolhido)" : ""}.
        </p>
      ) : (
        <fieldset>
          <legend className="text-sm font-semibold">Meses pagos</legend>
          <div className="mt-1 grid grid-cols-4 gap-1 sm:grid-cols-6">
            {feePeriods("monthly").map((m) => (
              <label
                key={m}
                className={`mt-0 flex items-center gap-1 font-normal capitalize ${selectable(m) ? "" : "text-base-content/50"}`}
              >
                <input
                  type="checkbox"
                  disabled={!selectable(m)}
                  checked={months.includes(m) && selectable(m)}
                  onChange={(e) => setMonths(e.target.checked ? [...months, m] : months.filter((x) => x !== m))}
                />
                {periodLabel(m)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <Field
        id="other-year"
        label="Também cobre períodos de outro ano (opcional)"
        hint="Ex.: um PIX em janeiro que paga dezembro do ano anterior e janeiro. Fica um lançamento só no Caixa."
      >
        <select
          value={otherYear ?? ""}
          onChange={(e) => {
            setOtherYear(e.target.value ? Number(e.target.value) : null);
            setOtherMonths([]);
          }}
        >
          <option value="">Não</option>
          <option value={year - 1}>{year - 1}</option>
          <option value={year + 1}>{year + 1}</option>
        </select>
      </Field>
      {otherYear !== null && other.isPending && <Loading />}
      {otherGrid?.feeModel === "none" && <p className="text-sm">Em {otherYear}, a sociedade não cobra contribuição.</p>}
      {otherGrid && otherGrid.feeModel !== "none" && (
        <fieldset>
          <legend className="text-sm font-semibold">Períodos de {otherYear}</legend>
          <div className="mt-1 grid grid-cols-4 gap-1 sm:grid-cols-6">
            {feePeriods(otherGrid.feeModel).map((m) => (
              <label
                key={m}
                className={`mt-0 flex items-center gap-1 font-normal capitalize ${otherSelectable(m) ? "" : "text-base-content/50"} ${m === ANNUAL_PERIOD ? "col-span-full" : ""}`}
              >
                <input
                  type="checkbox"
                  disabled={!otherSelectable(m)}
                  checked={otherMonths.includes(m) && otherSelectable(m)}
                  onChange={(e) =>
                    setOtherMonths(e.target.checked ? [...otherMonths, m] : otherMonths.filter((x) => x !== m))
                  }
                />
                {periodName(m, otherYear!)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="payment-date" label="Data do pagamento">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field id="payment-account" label="Conta">
          <select value={accountId || accounts.data?.[0]?.id || ""} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field
        id="payment-amount"
        label="Valor pago (R$)"
        hint={
          <>
            {annual
              ? "Sugerido: anuidade × pessoas"
              : `Sugerido: mensalidade × meses × pessoas${grid.fee === null ? " (mensalidade do ano não cadastrada)" : ""}`}
            {otherChosen.length > 0 && `, somando os períodos de ${otherYear} pelo valor daquele ano`}.
          </>
        }
      >
        <input inputMode="decimal" value={amountShown} onChange={(e) => setAmountText(e.target.value)} />
      </Field>
      {otherChosen.length > 0 && otherGrid?.fee === null && (
        <p role="note" className="alert alert-warning alert-soft text-sm">
          A mensalidade de {otherYear} não está cadastrada: os meses de {otherYear} ficaram fora do valor sugerido.
          Informe o valor pago ou cadastre os parâmetros de {otherYear}.
        </p>
      )}
      {suggested > 0 && parseBRL(amountShown) !== null && parseBRL(amountShown) !== suggested && (
        <p role="note" className="alert alert-warning alert-soft text-sm">
          O valor é diferente do sugerido ({formatBRL(suggested)}). Se for isso mesmo, pode registrar: o Caixa recebe o
          valor informado.
        </p>
      )}

      {error && (
        <p role="alert" className="alert alert-error alert-soft">
          {error}
        </p>
      )}
      <div className="modal-action mt-2">
        <button type="button" onClick={onDone}>
          Cancelar
        </button>
        <button type="submit" disabled={pay.isPending}>
          {pay.isPending ? "Registrando…" : "Registrar pagamento"}
        </button>
      </div>
    </form>
  );
}
