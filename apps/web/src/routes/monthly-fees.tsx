import {
  ANNUAL_PERIOD,
  feeEngagementLabels,
  feePaymentSchema,
  formatBRL,
  parseBRL,
  today,
  type FeeEngagement,
  type FeeModel,
  type FeePaymentInput,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "../components/Feedback";
import { useOrgYear } from "../org-year";
import { formatDate } from "./people";

const monthShort = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const allMonths = monthShort.map((_, i) => i + 1);
const engagementOrder: FeeEngagement[] = ["full", "regular", "partial", "none"];
const titles: Record<FeeModel, string> = { monthly: "Mensalidades", annual: "Anuidades", none: "Contribuições" };

export function MonthlyFeesPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/monthly-fees" });
  const { year } = useOrgYear();
  const [payingFor, setPayingFor] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  const grid = useFeeGrid(orgId, year);

  return (
    <main className="min-w-0">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="mb-0">{titles[grid.data?.feeModel ?? "monthly"]}</h1>
      </div>

      {grid.isPending && <p>Carregando…</p>}
      {grid.isError && <p role="alert">{grid.error.message}</p>}
      {grid.data?.feeModel === "none" && (
        <p className="mt-4 max-w-xl">
          Em {year}, a sociedade não cobra contribuição dos sócios. Para mudar, ajuste a contribuição em{" "}
          <Link to="/orgs/$orgId/year" params={{ orgId }}>Parâmetros do ano</Link>.
        </p>
      )}
      {grid.data && grid.data.feeModel !== "none" && (
        <>
          {grid.data.feeModel === "monthly" && grid.data.monthlyFee === null && (
            <p className="mt-2 text-amber-800">
              O valor da mensalidade de {year} não foi cadastrado. Cadastre em{" "}
              <Link to="/orgs/$orgId/year" params={{ orgId }}>Parâmetros do ano</Link> para o valor ser sugerido.
            </p>
          )}

          <dl className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded border border-zinc-200 p-3">
              <dt className="text-xs text-zinc-600">Arrecadado em {year}</dt>
              <dd className="font-semibold tabular-nums">{formatBRL(grid.data.collected)}</dd>
            </div>
            {engagementOrder.map((e) => (
              <div key={e} className="rounded border border-zinc-200 p-3">
                <dt className="text-xs text-zinc-600">{feeEngagementLabels[e]}</dt>
                <dd className="font-semibold">{grid.data.summary[e]} {grid.data.summary[e] === 1 ? "sócio" : "sócios"}</dd>
              </div>
            ))}
          </dl>

          {grid.data.rows.length === 0 ? (
            <p>
              Nenhum sócio ativo em {year}. Cadastre e arrole os sócios em{" "}
              <Link to="/orgs/$orgId/people" params={{ orgId }}>Pessoas</Link>.
            </p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[56rem] border-collapse text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="border-b border-zinc-300 px-2 py-2 text-left">Sócio</th>
                    {periodsOf(grid.data.feeModel).map((m) => (
                      <th key={m} scope="col" className="border-b border-zinc-300 px-1 py-2 text-center">{periodName(m, year)}</th>
                    ))}
                    <th scope="col" className="border-b border-zinc-300 px-2 py-2 text-left">Pagos</th>
                    <th scope="col" className="border-b border-zinc-300 px-2 py-2"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {grid.data.rows.map((r) => (
                    <tr key={r.personId}>
                      <th scope="row" className="border-b border-zinc-200 px-2 py-1 text-left font-normal">{r.fullName}</th>
                      {periodsOf(grid.data.feeModel).map((m) => {
                        const state = r.paid[m]
                          ? { mark: "✓", text: "pago", cls: "text-green-700" }
                          : !r.payable.includes(m)
                            ? { mark: "–", text: "não era sócio ativo", cls: "text-zinc-400" }
                            : r.due > r.paidDue && (m === ANNUAL_PERIOD || m <= grid.data.cutoffMonth)
                              ? { mark: "✗", text: "vencido sem pagamento", cls: "font-bold text-red-700" }
                              : { mark: "", text: "a vencer", cls: "" };
                        const paidBy = r.paid[m];
                        return (
                          <td key={m} className={`border-b border-zinc-200 px-1 py-1 text-center ${state.cls}`}>
                            {paidBy ? (
                              // O ✓ abre o pagamento, para conferir ou desfazer.
                              <button
                                type="button"
                                data-bare
                                className="cursor-pointer border-0 bg-transparent px-1 text-green-700 hover:underline"
                                onClick={() => { setPayingFor(null); setViewing(paidBy); }}
                                aria-label={`${r.fullName}, ${periodName(m, year)}: pago. Ver pagamento`}
                              >
                                ✓
                              </button>
                            ) : (
                              <>
                                <span aria-hidden="true">{state.mark}</span>
                                <span className="sr-only">{`${periodName(m, year)}: ${state.text}`}</span>
                              </>
                            )}
                          </td>
                        );
                      })}
                      <td className="border-b border-zinc-200 px-2 py-1 tabular-nums">
                        {r.paidDue}/{r.due}
                      </td>
                      <td className="border-b border-zinc-200 px-2 py-1">
                        <button type="button" onClick={() => { setViewing(null); setPayingFor(r.personId); }} aria-label={`Registrar pagamento de ${r.fullName}`}>
                          Registrar pagamento
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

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
          {viewing && <PaymentDetail key={viewing} orgId={orgId} transactionId={viewing} onDone={() => setViewing(null)} />}
        </>
      )}
    </main>
  );
}

function useFeeGrid(orgId: string, year: number, enabled = true) {
  return useQuery({
    queryKey: ["orgs", orgId, "monthly-fees", year],
    enabled,
    queryFn: async () => {
      const res = await api.orgs[":orgId"]["monthly-fees"].$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
}

const periodText = (month: number, year: number) => (month === ANNUAL_PERIOD ? `anuidade ${year}` : `${monthShort[month - 1]}/${year}`);

function PaymentDetail({ orgId, transactionId, onDone }: { orgId: string; transactionId: string; onDone: () => void }) {
  const { confirm: ask, toast } = useFeedback();
  const queryClient = useQueryClient();
  const payment = useQuery({
    queryKey: ["orgs", orgId, "monthly-fees", "payment", transactionId],
    queryFn: async () => {
      const res = await api.orgs[":orgId"]["monthly-fees"].payments[":id"].$get({ param: { orgId, id: transactionId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  // Desfazer = excluir o lançamento no Caixa; os meses ficam livres para registrar de novo.
  const undo = useMutation({
    mutationFn: async () => {
      const res = await api.orgs[":orgId"].transactions[":id"].$delete({ param: { orgId, id: transactionId } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => {
      // Fecha antes de atualizar: o pagamento não existe mais e a consulta dele daria 404.
      onDone();
      toast("Pagamento desfeito. Os meses voltaram a ficar em aberto.");
      queryClient.removeQueries({ queryKey: ["orgs", orgId, "monthly-fees", "payment", transactionId] });
      void queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "monthly-fees"] });
      void queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "transactions"] });
    },
  });

  const p = payment.data;
  const byPerson = Map.groupBy(p?.coverages ?? [], (cv) => cv.fullName);
  return (
    <section aria-labelledby="payment-detail-title" className="mt-6 max-w-xl rounded border border-zinc-300 p-4">
      <h2 id="payment-detail-title" className="mt-0">Pagamento registrado</h2>
      {payment.isPending && <p>Carregando…</p>}
      {payment.isError && <p role="alert">{payment.error.message}</p>}
      {p && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-zinc-600">Data</dt>
            <dd>{formatDate(p.date)}</dd>
            <dt className="text-zinc-600">Conta</dt>
            <dd>{p.accountName}</dd>
            <dt className="text-zinc-600">Valor</dt>
            <dd className="tabular-nums">{formatBRL(p.amount)}</dd>
            <dt className="text-zinc-600">Descrição</dt>
            <dd>{p.description}</dd>
            <dt className="text-zinc-600">Cobre</dt>
            <dd>
              <ul>
                {[...byPerson].map(([name, cvs]) => (
                  <li key={name}>{name}: {cvs.map((cv) => periodText(cv.month, cv.year)).join(", ")}</li>
                ))}
              </ul>
            </dd>
          </dl>
          <p className="mt-3 text-xs text-zinc-600">
            Algo errado (mês, pessoa, valor)? Desfaça e registre de novo. O lançamento sai do Caixa, os meses voltam a ficar em aberto e o histórico guarda o que foi desfeito.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={undo.isPending}
              onClick={() => void ask({ message: `Desfazer o pagamento de ${formatBRL(p.amount)} de ${formatDate(p.date)}? O lançamento sai do Caixa e os meses voltam a ficar em aberto.`, confirmLabel: "Desfazer pagamento", danger: true }).then((ok) => ok && undo.mutate())}
            >
              {undo.isPending ? "Desfazendo…" : "Desfazer pagamento"}
            </button>
            <button type="button" onClick={onDone}>Fechar</button>
          </div>
          {undo.isError && <p role="alert">{undo.error.message}</p>}
        </>
      )}
    </section>
  );
}

type GridData = {
  cutoffMonth: number;
  feeModel: FeeModel;
  monthlyFee: number | null;
  annualFee: number | null;
  rows: { personId: string; fullName: string; payable: number[]; paid: Record<string, string> }[];
};

const periodsOf = (model: FeeModel) => (model === "annual" ? [ANNUAL_PERIOD] : allMonths);
const periodName = (period: number, year: number) => (period === ANNUAL_PERIOD ? `Anuidade ${year}` : monthShort[period - 1]!);

const openPeriods = (g: GridData, id: string) => {
  const row = g.rows.find((r) => r.personId === id);
  return (row?.payable ?? []).filter((m) => !row?.paid[m]);
};
const feeOf = (g: GridData) => (g.feeModel === "annual" ? g.annualFee : g.feeModel === "monthly" ? g.monthlyFee : 0) ?? 0;

const feeErrors: Record<string, string> = {
  fee_already_paid: "Já está pago",
  fee_not_active: "A pessoa não era sócia ativa neste período (de cooperador, lance como doação no Caixa)",
  fees_disabled: "A sociedade não cobra contribuição dos sócios no ano",
};

function PaymentForm(props: { orgId: string; year: number; personId: string; grid: GridData; onDone: () => void }) {
  const { orgId, year, personId, grid, onDone } = props;
  const queryClient = useQueryClient();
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
  const [months, setMonths] = useState<number[]>(() => (annual ? [ANNUAL_PERIOD] : open(personId).filter((m) => m <= grid.cutoffMonth)));
  const [date, setDate] = useState(today());
  const [accountId, setAccountId] = useState("");
  const [amountText, setAmountText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const accounts = useQuery({
    queryKey: ["orgs", orgId, "accounts"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].accounts.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const payers = partner ? [personId, partner] : [personId];
  // Mês só pode ser marcado se estiver em aberto para todos os pagantes.
  const selectable = (m: number) => payers.every((id) => open(id).includes(m));
  const chosen = months.filter(selectable);
  const otherSelectable = (m: number) => !!otherGrid && payers.every((id) => openPeriods(otherGrid, id).includes(m));
  const otherChosen = otherMonths.filter(otherSelectable);
  const suggested = (feeOf(grid) * chosen.length + (otherGrid ? feeOf(otherGrid) * otherChosen.length : 0)) * payers.length;
  const amountShown = amountText ?? (suggested ? formatBRL(suggested).replace(/R\$\s?/, "") : "");

  const pay = useMutation({
    mutationFn: async (json: FeePaymentInput) => {
      const res = await api.orgs[":orgId"]["monthly-fees"].$post({ param: { orgId }, json });
      if (!res.ok) {
        const body = (await res.clone().json().catch(() => ({}))) as { error?: string; details?: string[] };
        if (body.error && feeErrors[body.error]) throw new Error(`${feeErrors[body.error]}: ${body.details?.join(", ")}.`);
        throw await apiError(res);
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "monthly-fees"] }),
        queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "transactions"] }),
      ]);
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
        ...(otherYear !== null && otherChosen.length ? payers.map((id) => ({ personId: id, year: otherYear, months: otherChosen })) : []),
      ],
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(issue?.path[0] === "amount" ? "Informe o valor pago (ex.: 20,00)." : (issue?.message ?? "Dados inválidos."));
    }
    setError(null);
    pay.mutate(parsed.data);
  }

  return (
    <section aria-labelledby="payment-title" className="mt-6 max-w-xl rounded border border-zinc-300 p-4">
      <h2 id="payment-title" className="mt-0">Pagamento de {person.fullName}</h2>
      <form onSubmit={submit} className="grid gap-1">
        <label htmlFor="partner">Pago junto com (opcional)</label>
        <select id="partner" value={partner} onChange={(e) => setPartner(e.target.value)}>
          <option value="">Ninguém</option>
          {grid.rows.filter((r) => r.personId !== personId).map((r) => <option key={r.personId} value={r.personId}>{r.fullName}</option>)}
        </select>

        {annual ? (
          <p className="mt-2 text-sm">Anuidade de {year}{chosen.length === 0 ? " (já paga por alguém escolhido)" : ""}.</p>
        ) : (
        <fieldset className="mt-2">
          <legend className="text-sm font-semibold">Meses pagos</legend>
          <div className="mt-1 grid grid-cols-6 gap-1">
            {allMonths.map((m) => (
              <label key={m} className={`mt-0 flex items-center gap-1 font-normal ${selectable(m) ? "" : "text-zinc-400"}`}>
                <input
                  type="checkbox"
                  disabled={!selectable(m)}
                  checked={months.includes(m) && selectable(m)}
                  onChange={(e) => setMonths(e.target.checked ? [...months, m] : months.filter((x) => x !== m))}
                />
                {monthShort[m - 1]}
              </label>
            ))}
          </div>
        </fieldset>
        )}

        <label htmlFor="other-year">Também cobre períodos de outro ano (opcional)</label>
        <select
          id="other-year"
          value={otherYear ?? ""}
          onChange={(e) => { setOtherYear(e.target.value ? Number(e.target.value) : null); setOtherMonths([]); }}
          aria-describedby="other-year-hint"
        >
          <option value="">Não</option>
          <option value={year - 1}>{year - 1}</option>
          <option value={year + 1}>{year + 1}</option>
        </select>
        <p id="other-year-hint" className="text-xs text-zinc-600">Ex.: um PIX em janeiro que paga dezembro do ano anterior e janeiro. Fica um lançamento só no Caixa.</p>
        {otherYear !== null && other.isPending && <p className="text-sm">Carregando {otherYear}…</p>}
        {otherGrid?.feeModel === "none" && <p className="text-sm">Em {otherYear}, a sociedade não cobra contribuição.</p>}
        {otherGrid && otherGrid.feeModel !== "none" && (
          <fieldset className="mt-1">
            <legend className="text-sm font-semibold">Períodos de {otherYear}</legend>
            <div className="mt-1 grid grid-cols-6 gap-1">
              {periodsOf(otherGrid.feeModel).map((m) => (
                <label key={m} className={`mt-0 flex items-center gap-1 font-normal ${otherSelectable(m) ? "" : "text-zinc-400"} ${m === ANNUAL_PERIOD ? "col-span-6" : ""}`}>
                  <input
                    type="checkbox"
                    disabled={!otherSelectable(m)}
                    checked={otherMonths.includes(m) && otherSelectable(m)}
                    onChange={(e) => setOtherMonths(e.target.checked ? [...otherMonths, m] : otherMonths.filter((x) => x !== m))}
                  />
                  {periodName(m, otherYear!)}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <label htmlFor="payment-date">Data do pagamento</label>
        <input id="payment-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />

        <label htmlFor="payment-account">Conta</label>
        <select id="payment-account" value={accountId || accounts.data?.[0]?.id || ""} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>

        <label htmlFor="payment-amount">Valor pago (R$)</label>
        <input id="payment-amount" inputMode="decimal" value={amountShown} onChange={(e) => setAmountText(e.target.value)} aria-describedby="payment-amount-hint" />
        <p id="payment-amount-hint" className="text-xs text-zinc-600">
          {annual
            ? "Sugerido: anuidade × pessoas"
            : `Sugerido: mensalidade × meses × pessoas${grid.monthlyFee === null ? " (mensalidade do ano não cadastrada)" : ""}`}
          {otherChosen.length > 0 && `, somando os períodos de ${otherYear} pelo valor daquele ano`}.
        </p>

        <div className="mt-3 flex gap-2">
          <button type="submit" disabled={pay.isPending}>{pay.isPending ? "Registrando…" : "Registrar pagamento"}</button>
          <button type="button" onClick={onDone}>Cancelar</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  );
}
