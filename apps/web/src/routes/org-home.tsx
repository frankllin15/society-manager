import { formatBRL } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { api, apiError } from "../api";
import { currentYear, useOrgYear } from "../org-year";
import { dateRange } from "./activities";
import type { OrgPath } from "./org-layout";

const monthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Attention = { key: string; tone: "warning" | "info"; text: ReactNode; to: OrgPath; action: string; onClick?: () => void };

export function OrgHomePage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/" });
  const { year, setYear } = useOrgYear();
  const dashboard = useQuery({
    queryKey: ["orgs", orgId, "dashboard", year],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].dashboard.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  if (dashboard.isPending) return <main><h1>Início</h1><p>Carregando…</p></main>;
  if (dashboard.isError) return <main><h1>Início</h1><p role="alert">{dashboard.error.message}</p></main>;
  const d = dashboard.data;
  const a = d.attention;
  const charges = d.feeModel !== "none";

  // Ordem de importância: o que trava o trabalho de outros (fichas) e o dinheiro vêm antes dos lembretes.
  const attention: Attention[] = [];
  if (a.pendingRegistrations > 0) {
    attention.push({ key: "fichas", tone: "warning", text: <>{plural(a.pendingRegistrations, "ficha cadastral aguarda", "fichas cadastrais aguardam")} aprovação.</>, to: "/orgs/$orgId/registrations", action: "Conferir fichas" });
  }
  if (charges && a.overdueMembers > 0) {
    attention.push({ key: "atrasos", tone: "warning", text: <>{plural(a.overdueMembers, "sócio está", "sócios estão")} com a contribuição em atraso.</>, to: "/orgs/$orgId/monthly-fees", action: "Ver contribuições" });
  }
  if (a.openMonths.length > 0) {
    const last = monthNames[a.openMonths.at(-1)! - 1];
    attention.push({
      key: "meses",
      tone: "warning",
      text: a.openMonths.length === 1 ? <>O mês de {last} ainda não foi conferido e fechado.</> : <>{a.openMonths.length} meses ainda não foram conferidos e fechados (o último é {last}).</>,
      to: "/orgs/$orgId/cash",
      action: "Conferir e fechar",
    });
  }
  if (a.expensesWithoutReceipt > 0) {
    attention.push({ key: "comprovantes", tone: "warning", text: <>{plural(a.expensesWithoutReceipt, "saída está", "saídas estão")} sem comprovante.</>, to: "/orgs/$orgId/cash", action: "Anexar comprovantes" });
  }
  if (a.nextYearParamsMissing) {
    attention.push({
      key: "proximo-ano",
      tone: "info",
      text: <>Os parâmetros de {year + 1} (contribuição, salário mínimo, % da ACI) ainda não foram cadastrados.</>,
      to: "/orgs/$orgId/year",
      action: `Cadastrar ${year + 1}`,
      onClick: () => setYear(year + 1),
    });
  }
  if (d.setup.hasParams && !a.aciConfirmed) {
    attention.push({ key: "aci", tone: "info", text: <>O pagamento da ACI de {year} à Federação ainda não foi confirmado.</>, to: "/orgs/$orgId/aci", action: "Ver ACI" });
  }

  const steps: { done: boolean; title: string; text: string; to: OrgPath; action: string }[] = [
    { done: d.setup.hasParams, title: "Parâmetros do ano", text: `Valor da contribuição, salário mínimo, % da ACI e saldo inicial de ${year}, como decidido em plenária.`, to: "/orgs/$orgId/year", action: "Cadastrar parâmetros" },
    { done: d.setup.hasAccounts, title: "Contas", text: "Onde o dinheiro fica: a conta do banco e o dinheiro em espécie.", to: "/orgs/$orgId/accounts", action: "Cadastrar contas" },
    { done: d.setup.hasPeople, title: "Pessoas", text: "Os sócios e demais participantes, um a um ou importando uma planilha.", to: "/orgs/$orgId/people", action: "Cadastrar pessoas" },
    { done: d.setup.hasTransactions, title: "Primeiro lançamento", text: "Uma entrada ou saída no Caixa, como numa planilha.", to: "/orgs/$orgId/cash", action: "Abrir o Caixa" },
  ];
  const setupDone = steps.every((s) => s.done);
  const nextStep = steps.find((s) => !s.done);

  return (
    <main className="grid max-w-5xl gap-6">
      <div>
        <h1 className="mb-1">Início</h1>
        <p className="text-base-content/70">O que precisa da sua atenção em {year} e atalhos para o dia a dia.</p>
      </div>

      {!setupDone && (
        <section aria-labelledby="setup-title" className="rounded-box border border-base-300 bg-base-100 p-4">
          <h2 id="setup-title" className="mt-0">Primeiros passos</h2>
          <p className="text-sm text-base-content/70">Para começar a usar, faça estes passos na ordem. Cada um fica marcado quando estiver feito.</p>
          <ol className="mt-3 grid gap-3">
            {steps.map((s, i) => (
              <li key={s.title} className="flex flex-wrap items-center gap-3">
                <span
                  className={`badge ${s.done ? "badge-success" : "badge-ghost"} shrink-0`}
                  aria-label={s.done ? "Feito" : "A fazer"}
                >
                  {s.done ? "✓" : i + 1}
                </span>
                <span className="min-w-48 flex-1">
                  <strong>{s.title}.</strong> {s.text}
                </span>
                {!s.done && (
                  <Link to={s.to} params={{ orgId }} className={`btn btn-sm no-underline ${s === nextStep ? "btn-primary" : ""}`}>{s.action}</Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="attention-title">
        <h2 id="attention-title" className="mt-0">Precisa de atenção</h2>
        {attention.length === 0 ? (
          <p className="alert alert-success">Tudo em dia. Nada pendente em {year}.</p>
        ) : (
          <ul className="grid gap-2">
            {attention.map((item) => (
              <li
                key={item.key}
                className={`flex flex-wrap items-center gap-3 rounded-box border border-base-300 border-l-4 bg-base-100 p-3 ${item.tone === "warning" ? "border-l-warning" : "border-l-info"}`}
              >
                {/* Cor só na borda e no selo: o texto fica escuro para ser fácil de ler. */}
                <span className={`badge ${item.tone === "warning" ? "badge-warning" : "badge-info badge-soft"}`}>{item.tone === "warning" ? "Pendente" : "Lembrete"}</span>
                <span className="min-w-48 flex-1">{item.text}</span>
                <Link to={item.to} params={{ orgId }} onClick={item.onClick} className="btn btn-sm no-underline">{item.action}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="actions-title">
        <h2 id="actions-title" className="mt-0">O que você quer fazer?</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <QuickAction to="/orgs/$orgId/cash" orgId={orgId} title="Lançar entrada ou saída" text="No Caixa, como numa planilha" />
          {charges && <QuickAction to="/orgs/$orgId/monthly-fees" orgId={orgId} title="Registrar contribuição" text={d.feeModel === "annual" ? "Anuidade de um sócio" : "Mensalidade de um sócio"} />}
          <QuickAction to="/orgs/$orgId/activities/new" orgId={orgId} title="Nova atividade" text="Programação do calendário" />
          <QuickAction to="/orgs/$orgId/people/new" orgId={orgId} title="Cadastrar pessoa" text="Sócio, cooperador ou visitante" />
        </div>
      </section>

      <section aria-labelledby="numbers-title">
        <h2 id="numbers-title" className="mt-0">Números de {year}</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={year < currentYear ? `Saldo no fim de ${year}` : "Saldo hoje"} value={formatBRL(d.numbers.balance)} note={d.setup.hasParams ? undefined : "Sem saldo inicial cadastrado"} />
          <Stat label="Entradas" value={formatBRL(d.numbers.income)} tone="text-success" />
          <Stat label="Saídas" value={formatBRL(d.numbers.expense)} tone="text-error" />
          {charges && <Stat label="Contribuições recebidas" value={formatBRL(d.numbers.collected)} />}
        </dl>
        <p className="mt-2 text-xs text-base-content/70">Entradas e saídas não incluem transferências entre contas nem dinheiro de terceiros.</p>
      </section>

      <section aria-labelledby="next-title">
        <h2 id="next-title" className="mt-0">Próximas atividades</h2>
        {d.upcomingActivities.length === 0 ? (
          <p>Nenhuma atividade marcada. <Link to="/orgs/$orgId/activities/new" params={{ orgId }}>Cadastrar uma atividade</Link></p>
        ) : (
          <ul className="grid gap-1">
            {d.upcomingActivities.map((act) => (
              <li key={act.id} className="flex flex-wrap gap-x-3 border-b border-base-300 py-2">
                <span className="w-44 text-sm text-base-content/70">{dateRange(act.startDate, act.endDate)}</span>
                <Link to="/orgs/$orgId/activities/$activityId" params={{ orgId, activityId: act.id }} className="font-semibold">{act.title}</Link>
                {act.location && <span className="text-sm text-base-content/70">{act.location}</span>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2"><Link to="/orgs/$orgId/activities" params={{ orgId }}>Ver o calendário completo</Link></p>
      </section>
    </main>
  );
}

function QuickAction(props: { to: OrgPath | "/orgs/$orgId/activities/new" | "/orgs/$orgId/people/new"; orgId: string; title: string; text: string }) {
  return (
    <Link
      to={props.to}
      params={{ orgId: props.orgId }}
      className="flex flex-col gap-1 rounded-box border border-base-300 bg-base-100 p-4 text-base-content no-underline shadow-sm transition hover:border-primary hover:no-underline hover:shadow"
    >
      <span className="font-semibold text-primary">{props.title} →</span>
      <span className="text-sm text-base-content/70">{props.text}</span>
    </Link>
  );
}

function Stat(props: { label: string; value: string; tone?: string; note?: string }) {
  return (
    <div className="rounded-box border border-base-300 bg-base-100 p-4">
      <dt className="text-sm text-base-content/70">{props.label}</dt>
      <dd className={`text-xl font-bold tabular-nums ${props.tone ?? ""}`}>{props.value}</dd>
      {props.note && <dd className="text-xs text-base-content/70">{props.note}</dd>}
    </div>
  );
}
