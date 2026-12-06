import {
  ageBands,
  attendanceRoleLabels,
  dateRange,
  duesBasisLabels,
  type EntryCategory,
  educationBandLabels,
  educationBands,
  entryCategories,
  type FeeEngagement,
  feeEngagementLabels,
  feeModelLabels,
  formatBRL,
  formatDate,
  formatPercent,
  type MandateRole,
  maritalStatusLabels,
  monthNames,
  plural,
  roleLabels,
  sexLabels,
} from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { Printer } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { api, ok } from "../app/api";
import { useOrgYear } from "../app/org-year";
import { useEntries } from "../app/queries";
import { useFeedback } from "../components/Feedback";
import { Field } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

const unknownLabel = "Não informado";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 break-inside-avoid-page">
      <h2 className="border-b border-base-300 pb-1 text-base font-bold uppercase tracking-wide">{title}</h2>
      <div className="mt-3 grid gap-2">{children}</div>
    </section>
  );
}

function CountTable({
  caption,
  counts,
  labels,
  order,
}: {
  caption: string;
  counts: Record<string, number>;
  labels: Record<string, string>;
  order?: readonly string[];
}) {
  const keys = order
    ? order.filter((k) => counts[k])
    : Object.keys(counts).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  if (keys.length === 0) return null;
  return (
    <table className="w-full max-w-sm border-collapse text-sm [&_td]:border-b [&_td]:border-base-300 [&_td]:py-1">
      <caption className="text-left font-semibold">{caption}</caption>
      <tbody>
        {keys.map((k) => (
          <tr key={k}>
            <td>{labels[k] ?? (k === "unknown" ? unknownLabel : k)}</td>
            <td className="text-right tabular-nums">{counts[k]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const boardSentence = (list: { role: MandateRole; name: string }[]) =>
  [...list]
    .sort((a, b) => Object.keys(roleLabels).indexOf(a.role) - Object.keys(roleLabels).indexOf(b.role))
    .map((m) => `${m.name} (${roleLabels[m.role]})`)
    .join(", ");

export function ReportPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/relatorio" });
  const { year } = useOrgYear();
  const [date, setDate] = useState<string | null>(null);
  // Trocar o ano no topo volta a data de corte para o padrão do ano.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o ano é o gatilho, não um valor lido no efeito.
  useEffect(() => setDate(null), [year]);
  const [showDetail, setShowDetail] = useState(false);
  const [texts, setTexts] = useState({ goals: "", closing: "" });

  const report = useQuery({
    queryKey: ["orgs", orgId, "report", year, date],
    queryFn: async () => {
      return ok(
        api.orgs[":orgId"].reports.annual.$get({
          param: { orgId },
          query: date ? { year: String(year), date } : { year: String(year) },
        }),
      );
    },
  });
  const entries = useEntries(orgId, year, showDetail);

  useEffect(() => {
    if (report.data) setTexts({ goals: report.data.texts.goals ?? "", closing: report.data.texts.closing ?? "" });
  }, [report.data]);

  const saveTexts = useMutation({
    mutationFn: async () => {
      await ok(
        api.orgs[":orgId"].reports.annual[":year"].texts.$put({ param: { orgId, year: String(year) }, json: texts }),
      );
    },
    onSuccess: () => {
      toast("Textos salvos.");
    },
  });

  const r = report.data;
  // Mensalidades no Caixa do ano (pela data do pagamento), para explicar a diferença para o arrecadado nos meses do ano.
  const cashFees = r?.finance.byCategory.find((c) => c.category === "monthly_fee")?.total ?? 0;
  const textArea = (key: "goals" | "closing", placeholder: string) => (
    <>
      <textarea
        aria-label={key === "goals" ? "Alvo estabelecido" : "Considerações finais"}
        value={texts[key]}
        onChange={(e) => setTexts({ ...texts, [key]: e.target.value })}
        rows={8}
        placeholder={placeholder}
        className="print:hidden"
      />
      <p className="hidden whitespace-pre-wrap print:block">{texts[key]}</p>
    </>
  );

  return (
    <main className="mx-auto grid max-w-4xl gap-4">
      <div className="print:hidden">
        <PageHeader
          title="Relatório anual"
          description="O relatório de atividades do ano, montado com os dados do sistema. Complete os textos, salve e imprima ou salve em PDF."
          actions={
            <button type="button" className="btn-primary" onClick={() => window.print()}>
              <Printer aria-hidden className="size-4" /> Imprimir / salvar PDF
            </button>
          }
        />
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <Field id="report-date" label="Dados até">
            <input
              type="date"
              className="w-auto"
              value={r?.date ?? ""}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </Field>
          <label className="mt-0 flex min-h-10 items-center gap-2 font-normal">
            <input
              type="checkbox"
              className="toggle toggle-primary"
              checked={showDetail}
              onChange={(e) => setShowDetail(e.target.checked)}
            />
            Incluir lançamentos detalhados
          </label>
        </div>
      </div>

      {report.isPending && <Loading />}
      {report.isError && (
        <p role="alert" className="alert alert-error alert-soft">
          {report.error.message}
        </p>
      )}

      {r && (
        // No papel, sem a moldura do cartão.
        <article className="card card-border bg-base-100 print:border-0 print:bg-transparent">
          <div className="card-body block print:p-0">
            <header className="text-center">
              <p className="text-sm uppercase tracking-wide">{r.organizationName}</p>
              <h2 className="mt-1 text-xl font-bold">RELATÓRIO DE ATIVIDADES {r.year}</h2>
              <p className="text-sm text-base-content/70">Dados até {formatDate(r.date)}</p>
            </header>

            <Section title="A diretoria">
              <p>
                {r.board.length
                  ? `A diretoria em ${r.year} foi composta por ${boardSentence(r.board)}.`
                  : "Nenhum membro de diretoria cadastrado para o ano."}
              </p>
            </Section>

            <Section title={`Atividades desenvolvidas em ${r.year}`}>
              {r.activities.filter((a) => a.recurring).length > 0 && (
                <>
                  <h3 className="font-semibold">Atividades recorrentes</h3>
                  <ul className="list-disc pl-5">
                    {r.activities
                      .filter((a) => a.recurring)
                      .map((a) => (
                        <li key={a.id}>
                          {a.title}
                          {a.description ? `: ${a.description}` : ""}
                          {a.meetings &&
                            ` ${plural(a.meetings.count, "encontro registrado", "encontros registrados")}, com média de ${a.meetings.average} ${a.meetings.average === 1 ? "presente" : "presentes"}.`}
                        </li>
                      ))}
                  </ul>
                </>
              )}
              {[
                ...Map.groupBy(
                  r.activities.filter((a) => !a.recurring),
                  (a) => Number(a.startDate.slice(5, 7)) - 1,
                ),
              ].map(([month, list]) => (
                <div key={month} className="break-inside-avoid">
                  <h3 className="mt-3 font-semibold">{monthNames[month]}</h3>
                  {list.map((a) => (
                    <div key={a.id} className="mt-2">
                      <p className="font-semibold">{a.title}</p>
                      {a.description && <p className="whitespace-pre-wrap">{a.description}</p>}
                      <p className="text-sm text-base-content/70">
                        {[
                          a.location && `Local: ${a.location}`,
                          `Data: ${dateRange(a.startDate, a.endDate)}`,
                          a.partners && `Em conjunto com: ${a.partners}`,
                          a.speakers.length > 0 && `${attendanceRoleLabels.speaker}: ${a.speakers.join(", ")}`,
                          a.attendance.total > 0 &&
                            `Participantes: ${a.attendance.total} (${a.attendance.members} sócios, ${a.attendance.nonMembers + a.attendance.guests} não sócios)`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  ))}
                </div>
              ))}
              {r.activities.length === 0 && <p>Nenhuma atividade cadastrada até a data.</p>}
            </Section>

            <Section title="Alvo estabelecido">
              {textArea("goals", "Tema do ano, ênfases e como foram trabalhados nas programações.")}
            </Section>

            <Section title="Estatística">
              <p>
                Temos {plural(r.statistics.total, "sócio", "sócios")}, sendo{" "}
                {plural(r.statistics.byType.active ?? 0, "sócio ativo", "sócios ativos")} e{" "}
                {plural(r.statistics.byType.cooperating ?? 0, "sócio cooperador", "sócios cooperadores")}.
              </p>
              <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
                <CountTable caption="Sexo" counts={r.statistics.bySex} labels={sexLabels} />
                <CountTable caption="Faixa etária" counts={r.statistics.byAge} labels={{}} order={ageBands} />
                <CountTable caption="Estado civil" counts={r.statistics.byMaritalStatus} labels={maritalStatusLabels} />
                <CountTable
                  caption="Escolaridade"
                  counts={r.statistics.byEducation}
                  labels={educationBandLabels}
                  order={[...educationBands, "unknown"]}
                />
                <CountTable caption="Tem filhos" counts={r.statistics.byChildren} labels={{ yes: "Sim", no: "Não" }} />
              </div>
            </Section>

            <Section title="Movimentação financeira">
              {!r.openingBalanceSet && (
                <p role="note" className="alert alert-warning alert-soft print:hidden">
                  O saldo inicial do ano não foi cadastrado em Parâmetros do ano: os valores partem de zero.
                </p>
              )}
              <table className="w-full max-w-xl border-collapse text-sm [&_td]:border-b [&_td]:border-base-300 [&_td]:py-1 [&_th]:py-1 [&_th]:text-left">
                <tbody>
                  <tr>
                    <td>Saldo inicial</td>
                    <td className="text-right tabular-nums">{formatBRL(r.finance.opening)}</td>
                  </tr>
                  <tr>
                    <th colSpan={2}>Receitas</th>
                  </tr>
                  {r.finance.byCategory
                    .filter((c) => c.direction === "in")
                    .map((c) => (
                      <tr key={`in-${c.category}`}>
                        <td className="pl-4">{entryCategories[c.category as EntryCategory]?.label ?? c.category}</td>
                        <td className="text-right tabular-nums">{formatBRL(c.total)}</td>
                      </tr>
                    ))}
                  <tr>
                    <th colSpan={2}>Despesas</th>
                  </tr>
                  {r.finance.byCategory
                    .filter((c) => c.direction === "out")
                    .map((c) => (
                      <tr key={`out-${c.category}`}>
                        <td className="pl-4">{entryCategories[c.category as EntryCategory]?.label ?? c.category}</td>
                        <td className="text-right tabular-nums">{formatBRL(c.total)}</td>
                      </tr>
                    ))}
                  <tr>
                    <td className="font-semibold">Resultado do período (receitas − despesas)</td>
                    <td className="text-right font-semibold tabular-nums">{formatBRL(r.finance.result)}</td>
                  </tr>
                  {(r.finance.thirdParty.income > 0 || r.finance.thirdParty.expense > 0) && (
                    <tr>
                      <td>Valores de terceiros (arrecadados e repassados)</td>
                      <td className="text-right tabular-nums">
                        {formatBRL(r.finance.thirdParty.income)} / {formatBRL(r.finance.thirdParty.expense)}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className="font-semibold">Saldo em {formatDate(r.date)}</td>
                    <td className="text-right font-semibold tabular-nums">{formatBRL(r.finance.closing)}</td>
                  </tr>
                </tbody>
              </table>

              <h3 className="mt-3 font-semibold">Resumo mensal</h3>
              <table className="w-full max-w-xl border-collapse text-sm [&_td]:border-b [&_td]:border-base-300 [&_td]:py-1 [&_th]:border-b [&_th]:border-base-300 [&_th]:py-1">
                <thead>
                  <tr>
                    <th className="text-left">Mês</th>
                    <th className="text-right">Receitas</th>
                    <th className="text-right">Despesas</th>
                    <th className="text-right">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Todos os meses até a data dos dados, mesmo sem movimento: um mês fora da tabela parece esquecido. */}
                  {r.finance.byMonth
                    .filter((m) => `${r.year}-${String(m.month).padStart(2, "0")}` <= r.date.slice(0, 7))
                    .map((m) => (
                      <tr key={m.month}>
                        <td>{monthNames[m.month - 1]}</td>
                        <td className="text-right tabular-nums">{formatBRL(m.income)}</td>
                        <td className="text-right tabular-nums">{formatBRL(m.expense)}</td>
                        <td className="text-right tabular-nums">{formatBRL(m.result)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>

              <h3 className="mt-3 font-semibold">Contribuição dos sócios</h3>
              {r.contributions.feeModel === "none" ? (
                <p>Sem cobrança de contribuição dos sócios em {r.year}.</p>
              ) : (
                <p>
                  {feeModelLabels[r.contributions.feeModel]}: {formatBRL(r.contributions.collected)} arrecadados.{" "}
                  {(Object.keys(feeEngagementLabels) as FeeEngagement[])
                    .map((k) => `${feeEngagementLabels[k]}: ${r.contributions.summary[k]}`)
                    .join("; ")}
                  .{" "}
                  {cashFees !== r.contributions.collected &&
                    `No Caixa de ${r.year} entraram ${formatBRL(cashFees)} em mensalidades: a diferença são pagamentos de meses de outros anos feitos em ${r.year}, ou de meses de ${r.year} pagos em outro ano.`}
                </p>
              )}

              {r.grants.length > 0 && (
                <>
                  <h3 className="mt-3 font-semibold">Verbas do Conselho</h3>
                  <ul className="list-disc pl-5">
                    {r.grants.map((g) => (
                      <li key={g.id}>
                        {g.purpose}: aprovada {formatBRL(g.execution.approved)}
                        {g.approvedOn ? ` em ${formatDate(g.approvedOn)}` : ""}; recebida{" "}
                        {formatBRL(g.execution.received)}; gasta {formatBRL(g.execution.spent)}
                        {g.execution.returned > 0 ? `; devolvida ${formatBRL(g.execution.returned)}` : ""}
                        {/* Gasto além do recebido não é dívida com o Conselho: a diferença saiu do caixa da sociedade. */}
                        {g.execution.balance < 0
                          ? ` (${formatBRL(g.execution.received)} da verba e ${formatBRL(-g.execution.balance)} do caixa da sociedade); saldo ${formatBRL(0)}`
                          : `; saldo ${formatBRL(g.execution.balance)}`}
                        {g.execution.toReceive > 0 ? ` (ainda a receber: ${formatBRL(g.execution.toReceive)})` : ""}.
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <h3 className="mt-3 font-semibold">ACI (Anuidade por Contribuição Individual)</h3>
              {r.aci.confirmed ? (
                <p>
                  Paga à Federação: {formatBRL(r.aci.confirmed.total)} ({r.aci.confirmed.memberCount} sócios ×{" "}
                  {formatBRL(r.aci.confirmed.perMember)}, {duesBasisLabels[r.aci.confirmed.basis].toLowerCase()}).
                </p>
              ) : r.aci.simulations && r.aci.rateBps !== null && r.aci.minimumWage !== null ? (
                <p>
                  Valor a ser pago ({formatPercent(r.aci.rateBps)}% do salário mínimo por sócio,{" "}
                  {formatBRL(r.aci.simulations.allActive!.perMember)}): {r.aci.simulations.contributors!.memberCount}{" "}
                  sócios que contribuíram = {formatBRL(r.aci.simulations.contributors!.total)}; todos os{" "}
                  {r.aci.simulations.allActive!.memberCount} ativos = {formatBRL(r.aci.simulations.allActive!.total)}.
                  Saldo depois: {formatBRL(r.finance.closing - r.aci.simulations.contributors!.total)} ou{" "}
                  {formatBRL(r.finance.closing - r.aci.simulations.allActive!.total)}.
                </p>
              ) : (
                <p>Parâmetros da ACI não cadastrados.</p>
              )}

              {showDetail && (
                <>
                  <h3 className="mt-3 font-semibold">Detalhamento de lançamentos</h3>
                  {entries.isPending && (
                    <div className="print:hidden">
                      <Loading />
                    </div>
                  )}
                  {entries.data &&
                    [
                      ...Map.groupBy(
                        entries.data.rows.filter((t) => t.date <= r.date),
                        (t) => Number(t.date.slice(5, 7)) - 1,
                      ),
                    ].map(([month, rows]) => (
                      <table
                        key={month}
                        className="mt-2 w-full border-collapse text-xs [&_td]:border-b [&_td]:border-base-300 [&_td]:py-0.5"
                      >
                        <caption className="text-left font-semibold">{monthNames[month]}</caption>
                        <tbody>
                          {rows.map((t) => (
                            <tr key={t.id}>
                              <td className="w-20">{formatDate(t.date)}</td>
                              <td>{t.description}</td>
                              <td className="w-24 text-right tabular-nums">
                                {t.direction === "in" ? formatBRL(t.amount) : ""}
                              </td>
                              <td className="w-24 text-right tabular-nums">
                                {t.direction === "out" ? formatBRL(t.amount) : ""}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ))}
                </>
              )}
            </Section>

            {r.electedBoard.length > 0 && (
              <Section title={`Diretoria eleita para ${r.year + 1}`}>
                <ul className="list-disc pl-5">
                  {[...r.electedBoard]
                    .sort((a, b) => Object.keys(roleLabels).indexOf(a.role) - Object.keys(roleLabels).indexOf(b.role))
                    .map((m) => (
                      <li key={m.role}>
                        {roleLabels[m.role]}: {m.name}
                      </li>
                    ))}
                </ul>
              </Section>
            )}

            <Section title="Considerações finais">
              {textArea("closing", "Agradecimentos e considerações da diretoria.")}
            </Section>

            <div className="mt-4 flex flex-wrap items-center gap-3 print:hidden">
              <button type="button" disabled={saveTexts.isPending} onClick={() => saveTexts.mutate()}>
                {saveTexts.isPending ? "Salvando…" : "Salvar textos"}
              </button>
              {saveTexts.isError && (
                <span role="alert" className="text-error">
                  {saveTexts.error.message}
                </span>
              )}
            </div>

            <div className="mt-16 hidden grid-cols-2 gap-12 text-center text-sm print:grid">
              <p className="border-t border-base-content/40 pt-1">Presidente</p>
              <p className="border-t border-base-content/40 pt-1">Tesoureiro</p>
            </div>
          </div>
        </article>
      )}
    </main>
  );
}
