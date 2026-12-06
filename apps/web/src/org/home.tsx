import { formatBRL, monthNames, plural, upcomingWhen } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { CalendarDays, Check, HandCoins, type LucideIcon, Plus, Users, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { api, ok } from "../app/api";
import { currentYear, useOrgYear } from "../app/org-year";
import { EmptyState } from "../components/EmptyState";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { Stat, StatGrid } from "../components/StatGrid";
import type { OrgPath } from "./layout";

type Attention = {
  key: string;
  tone: "warning" | "info";
  text: ReactNode;
  to: OrgPath;
  action: string;
  onClick?: () => void;
};

export function OrgHomePage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/" });
  const { year, setYear } = useOrgYear();
  const dashboard = useQuery({
    queryKey: ["orgs", orgId, "dashboard", year],
    queryFn: async () => {
      return ok(api.orgs[":orgId"].dashboard.$get({ param: { orgId }, query: { year: String(year) } }));
    },
  });

  // Lançamento rápido no topo: no celular, os atalhos ficam lá embaixo, depois das pendências.
  const header = (
    <PageHeader
      title="Início"
      description={`O que precisa da sua atenção em ${year} e atalhos para o dia a dia.`}
      actions={
        <Link to="/sociedades/$orgId/caixa/lancamento-rapido" params={{ orgId }} className="btn btn-primary">
          <Zap aria-hidden className="size-4" /> Lançamento rápido
        </Link>
      }
    />
  );
  if (dashboard.isPending)
    return (
      <main>
        {header}
        <Loading />
      </main>
    );
  if (dashboard.isError)
    return (
      <main>
        {header}
        <p role="alert" className="alert alert-error alert-soft">
          {dashboard.error.message}
        </p>
      </main>
    );
  const d = dashboard.data;
  const a = d.attention;
  const charges = d.feeModel !== "none";

  // Ordem de importância: o que trava o trabalho de outros (fichas) e o dinheiro vêm antes dos lembretes.
  const attention: Attention[] = [];
  if (a.pendingRegistrations > 0) {
    attention.push({
      key: "fichas",
      tone: "warning",
      text: <>{plural(a.pendingRegistrations, "ficha cadastral aguarda", "fichas cadastrais aguardam")} aprovação.</>,
      to: "/sociedades/$orgId/fichas",
      action: "Conferir fichas",
    });
  }
  if (charges && a.overdueMembers > 0) {
    attention.push({
      key: "atrasos",
      tone: "warning",
      text: <>{plural(a.overdueMembers, "sócio está", "sócios estão")} com a contribuição em atraso.</>,
      to: "/sociedades/$orgId/contribuicoes",
      action: "Ver contribuições",
    });
  }
  if (a.openMonths.length > 0) {
    const last = monthNames[a.openMonths.at(-1)! - 1]!.toLowerCase();
    attention.push({
      key: "meses",
      tone: "warning",
      text:
        a.openMonths.length === 1 ? (
          <>O mês de {last} ainda não foi conferido e fechado.</>
        ) : (
          <>
            {a.openMonths.length} meses ainda não foram conferidos e fechados (o último é {last}).
          </>
        ),
      to: "/sociedades/$orgId/caixa",
      action: "Conferir e fechar",
    });
  }
  if (a.expensesWithoutReceipt > 0) {
    attention.push({
      key: "comprovantes",
      tone: "warning",
      text: <>{plural(a.expensesWithoutReceipt, "saída está", "saídas estão")} sem comprovante.</>,
      to: "/sociedades/$orgId/caixa",
      action: "Anexar comprovantes",
    });
  }
  if (a.openingMismatch) {
    attention.push({
      key: "saldo-inicial",
      tone: "warning",
      text: (
        <>
          O saldo inicial de {year} ({formatBRL(a.openingMismatch.saved)}) é diferente do saldo final de {year - 1} (
          {formatBRL(a.openingMismatch.previousClosing)}).
        </>
      ),
      to: "/sociedades/$orgId/parametros",
      action: "Conferir o saldo inicial",
    });
  }
  if (a.nextYearParamsMissing) {
    attention.push({
      key: "proximo-ano",
      tone: "info",
      text: <>Os parâmetros de {year + 1} (contribuição, salário mínimo, % da ACI) ainda não foram cadastrados.</>,
      to: "/sociedades/$orgId/parametros",
      action: `Cadastrar ${year + 1}`,
      onClick: () => setYear(year + 1),
    });
  }
  if (d.setup.hasParams && !a.aciConfirmed) {
    attention.push({
      key: "aci",
      tone: "info",
      text: <>O pagamento da ACI de {year} à Federação ainda não foi confirmado.</>,
      to: "/sociedades/$orgId/aci",
      action: "Ver ACI",
    });
  }

  const steps: { done: boolean; title: string; text: string; to: OrgPath; action: string }[] = [
    {
      done: d.setup.hasParams,
      title: "Parâmetros do ano",
      text: `Valor da contribuição, salário mínimo, % da ACI e saldo inicial de ${year}, como decidido em plenária.`,
      to: "/sociedades/$orgId/parametros",
      action: "Cadastrar parâmetros",
    },
    {
      done: d.setup.hasAccounts,
      title: "Contas",
      text: "Onde o dinheiro fica: a conta do banco e o dinheiro em espécie.",
      to: "/sociedades/$orgId/contas",
      action: "Cadastrar contas",
    },
    {
      done: d.setup.hasPeople,
      title: "Pessoas",
      text: "Os sócios e demais participantes, um a um ou importando uma planilha.",
      to: "/sociedades/$orgId/pessoas",
      action: "Cadastrar pessoas",
    },
    {
      done: d.setup.hasBoard,
      title: "Acesso da diretoria",
      text: 'Na ficha de cada membro, "Gerar acesso" cria o login e a senha provisória; depois, inclua a pessoa em Diretoria.',
      to: "/sociedades/$orgId/diretoria",
      action: "Montar a diretoria",
    },
    {
      done: d.setup.hasEntries,
      title: "Primeiro lançamento",
      text: "Uma entrada ou saída no Caixa, como numa planilha.",
      to: "/sociedades/$orgId/caixa",
      action: "Abrir o Caixa",
    },
  ];
  const setupDone = steps.every((s) => s.done);
  const nextStep = steps.find((s) => !s.done);

  return (
    <main>
      {header}
      <div className="grid gap-6">
        {!setupDone && (
          <section aria-labelledby="setup-title" className="card card-border bg-base-100">
            <div className="card-body gap-2">
              <h2 id="setup-title" className="card-title mt-0">
                Primeiros passos
              </h2>
              <p className="text-sm text-base-content/70">
                Para começar a usar, faça estes passos na ordem. Cada um fica marcado quando estiver feito.
              </p>
              <ol className="steps steps-vertical">
                {steps.map((s) => (
                  <li
                    key={s.title}
                    className={`step ${s.done ? "step-success" : ""}`}
                    data-content={s.done ? "✓" : undefined}
                  >
                    <div className="flex flex-wrap items-center gap-3 py-2 text-left">
                      <span className="min-w-48 flex-1">
                        <span className="sr-only">{s.done ? "Feito: " : "A fazer: "}</span>
                        <strong>{s.title}.</strong> {s.text}
                      </span>
                      {!s.done && (
                        <Link
                          to={s.to}
                          params={{ orgId }}
                          className={`btn btn-sm ${s === nextStep ? "btn-primary" : ""}`}
                        >
                          {s.action}
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        <section aria-labelledby="attention-title" className="grid gap-2">
          <h2 id="attention-title" className="mt-0">
            Precisa de atenção
          </h2>
          {attention.length === 0 ? (
            <p role="status" className="alert alert-success alert-soft">
              <Check aria-hidden className="size-5" /> Tudo em dia. Nada pendente em {year}.
            </p>
          ) : (
            <ul className="list rounded-box border border-base-300 bg-base-100">
              {attention.map((item) => (
                // flex em vez da grade do list-row: no celular o texto precisa da linha toda.
                <li key={item.key} className="list-row flex flex-wrap items-center gap-3">
                  {/* Cor só no selo: o texto fica escuro para ser fácil de ler. */}
                  <span className={`badge badge-soft ${item.tone === "warning" ? "badge-warning" : "badge-info"}`}>
                    {item.tone === "warning" ? "Pendente" : "Lembrete"}
                  </span>
                  <span className="min-w-48 flex-1">{item.text}</span>
                  <Link to={item.to} params={{ orgId }} onClick={item.onClick} className="btn btn-sm">
                    {item.action}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="actions-title" className="grid gap-2">
          <h2 id="actions-title" className="mt-0">
            O que você quer fazer?
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
            <QuickAction
              to="/sociedades/$orgId/caixa/lancamento-rapido"
              orgId={orgId}
              icon={Zap}
              title="Lançamento rápido"
              text="Uma entrada ou saída pelo celular, em poucos toques"
            />
            {charges && (
              <QuickAction
                to="/sociedades/$orgId/contribuicoes"
                orgId={orgId}
                icon={HandCoins}
                title="Registrar contribuição"
                text={d.feeModel === "annual" ? "Anuidade de um sócio" : "Mensalidade de um sócio"}
              />
            )}
            <QuickAction
              to="/sociedades/$orgId/atividades/nova"
              orgId={orgId}
              icon={CalendarDays}
              title="Nova atividade"
              text="Programação do calendário"
            />
            <QuickAction
              to="/sociedades/$orgId/pessoas/nova"
              orgId={orgId}
              icon={Users}
              title="Cadastrar pessoa"
              text="Sócio, cooperador ou visitante"
            />
          </div>
        </section>

        <section aria-labelledby="numbers-title" className="grid gap-2">
          <h2 id="numbers-title" className="mt-0">
            Números de {year}
          </h2>
          <StatGrid>
            <Stat
              label={year < currentYear ? `Saldo no fim de ${year}` : "Saldo hoje"}
              value={formatBRL(d.numbers.balance)}
              note={d.setup.hasParams ? undefined : "Sem saldo inicial cadastrado"}
            />
            <Stat label="Entradas" value={formatBRL(d.numbers.income)} tone="text-success" />
            <Stat label="Saídas" value={formatBRL(d.numbers.expense)} tone="text-error" />
            {charges && <Stat label="Contribuições recebidas" value={formatBRL(d.numbers.collected)} />}
          </StatGrid>
          <p className="text-xs text-base-content/70">
            Entradas e saídas não incluem transferências entre contas nem dinheiro de terceiros.
          </p>
        </section>

        <section aria-labelledby="next-title" className="grid gap-2">
          <h2 id="next-title" className="mt-0">
            Próximas atividades
          </h2>
          {d.upcomingActivities.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              action={
                <Link to="/sociedades/$orgId/atividades/nova" params={{ orgId }} className="btn">
                  <Plus aria-hidden className="size-4" /> Cadastrar uma atividade
                </Link>
              }
            >
              <p>Nenhuma atividade marcada.</p>
            </EmptyState>
          ) : (
            <ul className="list rounded-box border border-base-300 bg-base-100">
              {d.upcomingActivities.map((act) => (
                <li key={act.id} className="list-row flex flex-wrap gap-x-3">
                  <span className="w-44 text-sm text-base-content/70">{upcomingWhen(act)}</span>
                  <Link
                    to="/sociedades/$orgId/atividades/$activityId"
                    params={{ orgId, activityId: act.id }}
                    className="font-semibold"
                  >
                    {act.title}
                  </Link>
                  {act.location && <span className="text-sm text-base-content/70">{act.location}</span>}
                </li>
              ))}
            </ul>
          )}
          <p>
            <Link to="/sociedades/$orgId/atividades" params={{ orgId }}>
              Ver o calendário completo
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}

function QuickAction(props: { to: OrgPath; orgId: string; icon: LucideIcon; title: string; text: string }) {
  return (
    <Link
      to={props.to}
      params={{ orgId: props.orgId }}
      className="flex flex-col gap-1 rounded-box border border-base-300 bg-base-100 p-4 text-base-content no-underline shadow-sm transition hover:border-primary hover:no-underline hover:shadow"
    >
      <span className="flex items-center gap-2 font-semibold text-primary">
        <props.icon aria-hidden className="size-5" /> {props.title}
      </span>
      <span className="text-sm text-base-content/70">{props.text}</span>
    </Link>
  );
}
