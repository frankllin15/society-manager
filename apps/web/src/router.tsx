import { useQuery } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect, useMatch, useMatches } from "@tanstack/react-router";
import { Building2, ChevronDown, CircleUser, KeyRound, LogOut } from "lucide-react";
import type { CSSProperties } from "react";
import { api, apiError } from "./api";
import { authClient, shownLogin } from "./auth-client";
import { currentYear, OrgYearProvider, useOrgYear, yearOptions } from "./org-year";
import { FeedbackProvider } from "./components/Feedback";
import { pageClass } from "./components/PageHeader";
import { homeHelp } from "./help/home";
import { loginHelp, orgSetupHelp, passwordHelp } from "./help/login";
import { aciHelp } from "./help/aci";
import { memberHelp } from "./help/member";
import { historyHelp } from "./help/history";
import { grantsHelp } from "./help/grants";
import { reportHelp } from "./help/report";
import { activitiesHelp, activityHelp } from "./help/activities";
import { boardHelp } from "./help/board";
import { cashHelp, quickCashHelp } from "./help/cash";
import { monthlyFeesHelp } from "./help/monthly-fees";
import { accountsHelp, orgHomeHelp, yearHelp } from "./help/org";
import { peopleHelp, peopleImportHelp, personHelp } from "./help/people";
import { publicFormHelp, registrationsHelp } from "./help/registrations";
import { AccountsPage } from "./routes/accounts";
import { AciPage } from "./routes/aci";
import { MemberPage } from "./routes/member";
import { HistoryPage } from "./routes/history";
import { GrantsPage } from "./routes/grants";
import { ReportPage } from "./routes/report";
import { ActivitiesPage } from "./routes/activities";
import { ActivityPage, NewActivityPage } from "./routes/activity";
import { BoardPage } from "./routes/board";
import { CashPage } from "./routes/cash";
import { QuickCashPage } from "./routes/cash-quick";
import { MonthlyFeesPage } from "./routes/monthly-fees";
import { HomePage } from "./routes/home";
import { LoginPage } from "./routes/login";
import { OrgSetupPage } from "./routes/org-setup";
import { PasswordPage } from "./routes/password";
import { OrgHomePage } from "./routes/org-home";
import { OrgLayout } from "./routes/org-layout";
import { PeoplePage } from "./routes/people";
import { PeopleImportPage } from "./routes/people-import";
import { NewPersonPage, PersonPage } from "./routes/person";
import { PublicFormPage } from "./routes/public-form";
import { RegistrationsPage } from "./routes/registrations";
import { YearPage } from "./routes/year";
import { electionEventsHelp, electionPanelHelp, electionReportHelp, electionSetupHelp, electionsHelp, voteHelp } from "./help/elections";
import { ElectionsPage } from "./routes/elections";
import { ElectionLayout } from "./routes/election-layout";
import { ElectionPanelPage } from "./routes/election-panel";
import { ElectionSetupPage } from "./routes/election-setup";
import { ElectionEventsPage, ElectionReportPage } from "./routes/election-report";
import { VotePage } from "./routes/vote";
import { ScreenPage } from "./routes/screen";



function Shell() {
  // Dentro de uma sociedade, a mesma faixa do topo mostra a sociedade e o ano, que valem para todas as telas dela.
  const orgId = useMatch({ from: "/authed/sociedades/$orgId", shouldThrow: false })?.params.orgId;
  // Votação no celular e telão: tela cheia, sem a faixa do topo.
  const bare = useMatches({ select: (ms) => ms.some((m) => m.staticData.bare) });
  if (bare) return <FeedbackProvider><Outlet /></FeedbackProvider>;
  const page = (
    <>
      <AppBar orgId={orgId} />
      {orgId ? <Outlet /> : <div className={pageClass}><Outlet /></div>}
    </>
  );
  return <FeedbackProvider>{orgId ? <OrgYearProvider key={orgId} orgId={orgId}>{page}</OrgYearProvider> : page}</FeedbackProvider>;
}

function AppBar({ orgId }: { orgId?: string }) {
  const session = authClient.useSession();
  const { year, setYear } = useOrgYear();
  const mandates = useQuery({
    queryKey: ["me", "mandates"],
    enabled: !!orgId,
    queryFn: async () => {
      const res = await api.me.mandates.$get();
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const orgName = mandates.data?.find((m) => m.organizationId === orgId)?.organizationName;
  const multipleOrgs = new Set(mandates.data?.map((m) => m.organizationId)).size > 1;

  // Uma linha só, também no celular: sociedade, ano e o menu da conta (senha, trocar de sociedade, sair).
  return (
    <header className="navbar min-h-0 gap-3 border-b border-base-300 bg-base-100 px-4 py-2 lg:px-6 print:hidden">
      <div className="flex min-w-0 flex-1 items-baseline gap-x-2">
        {/* Dentro de uma sociedade, no celular, só o nome dela: o do app não cabe junto. */}
        <Link to="/" className={`shrink-0 font-bold text-base-content ${orgId ? "hidden text-sm md:inline" : "text-lg"}`}>Gestão da Sociedade</Link>
        {orgId && (
          <>
            <span aria-hidden="true" className="hidden text-base-content/50 md:inline">·</span>
            <span className="truncate text-lg font-bold" title={orgName}>{orgName ?? "Sociedade"}</span>
          </>
        )}
      </div>
      {orgId && (
        <div className="flex shrink-0 items-center gap-2">
          <label htmlFor="org-year" className="m-0 hidden sm:inline">Ano</label>
          <select id="org-year" className="w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Ano" aria-describedby="year-hint">
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
                {y === currentYear ? " (atual)" : y === currentYear + 1 ? " (próximo)" : ""}
              </option>
            ))}
          </select>
          <span id="year-hint" className="sr-only">Vale para todas as telas</span>
        </div>
      )}
      {session.data && <AccountMenu login={shownLogin(session.data.user)} canChangePassword={!session.data.user.mustChangePassword} multipleOrgs={multipleOrgs} />}
    </header>
  );
}

/** Menu da conta: o login de quem entrou e as ações que não são do dia a dia. Fecha com Esc ou clique fora (popover). */
function AccountMenu({ login, canChangePassword, multipleOrgs }: { login: string; canChangePassword: boolean; multipleOrgs: boolean }) {
  const close = (e: { currentTarget: HTMLElement }) => (e.currentTarget.closest("[popover]") as HTMLElement | null)?.hidePopover();
  return (
    <>
      <button
        type="button"
        popoverTarget="account-menu"
        aria-label={`Conta${login ? ` de ${login}` : ""}: trocar senha e sair`}
        className="btn-ghost shrink-0 gap-1 px-2 font-normal"
        style={{ anchorName: "--account-menu" } as CSSProperties}
      >
        <CircleUser aria-hidden className="size-5" />
        <span className="hidden max-w-40 truncate md:inline">{login || "Conta"}</span>
        <ChevronDown aria-hidden className="size-4" />
      </button>
      <ul popover="auto" id="account-menu" className="dropdown dropdown-end menu w-60 rounded-box border border-base-300 bg-base-100 p-2 text-base-content shadow" style={{ positionAnchor: "--account-menu" } as CSSProperties}>
        {login && <li className="menu-title truncate">{login}</li>}
        {multipleOrgs && (
          <li>
            <Link to="/" onClick={close}><Building2 aria-hidden className="size-4" /> Trocar de sociedade</Link>
          </li>
        )}
        {canChangePassword && (
          <li>
            <Link to="/senha" onClick={close}><KeyRound aria-hidden className="size-4" /> Trocar senha</Link>
          </li>
        )}
        <li>
          <button type="button" data-bare onClick={() => authClient.signOut().then(() => window.location.assign("/entrar"))}>
            <LogOut aria-hidden className="size-4" /> Sair
          </button>
        </li>
      </ul>
    </>
  );
}

const rootRoute = createRootRoute({ component: Shell });

// Endereços antigos (em inglês), de e-mails já enviados e favoritos: levam ao endereço novo.
const legacySegments: [string, string][] = [
  ["cash/new", "caixa/lancamento-rapido"], ["people/new", "pessoas/nova"], ["people/import", "pessoas/importar"], ["activities/new", "atividades/nova"],
  ["monthly-fees", "contribuicoes"], ["cash", "caixa"], ["grants", "verbas"], ["people", "pessoas"], ["registrations", "fichas"], ["activities", "atividades"],
  ["report", "relatorio"], ["year", "parametros"], ["accounts", "contas"], ["board", "diretoria"], ["history", "historico"],
];
export function legacyHref(splat: string, search: string) {
  const [orgId = "", ...rest] = splat.split("/");
  let path = rest.join("/");
  const hit = legacySegments.find(([old]) => path === old || path.startsWith(`${old}/`));
  if (hit) path = hit[1] + path.slice(hit[0].length);
  const query = search.replace(/([?&])month=/, "$1mes=").replace(/([?&])activityId=/, "$1atividade=").replace(/([?&])payFor=/, "$1pagar=");
  return `/sociedades/${orgId}${path ? `/${path}` : ""}${query}`;
}
const legacyLoginRoute = createRoute({ getParentRoute: () => rootRoute, path: "/login", beforeLoad: () => { throw redirect({ to: "/entrar" }); } });
const legacyMemberRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/member/$orgId",
  beforeLoad: ({ params }) => { throw redirect({ to: "/socio/$orgId", params: { orgId: params.orgId } }); },
});
const legacyOrgRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/orgs/$",
  beforeLoad: ({ params, location }) => { throw redirect({ href: legacyHref(params._splat ?? "", location.searchStr) }); },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entrar",
  component: LoginPage,
  staticData: { help: loginHelp },
});

// Ficha cadastral pública: sem login, acessada pelo segredo do link.
const publicFormRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ficha/$token",
  component: PublicFormPage,
  staticData: { help: publicFormHelp },
});

// Criar a sociedade pelo link de uso único (sem login: a conta nasce aqui).
const orgSetupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/criar-sociedade/$token",
  component: OrgSetupPage,
  staticData: { help: orgSetupHelp },
});

// Criar a senha (primeiro acesso) ou trocar. Fora do "authed" para não cair no desvio abaixo.
const passwordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/senha",
  component: PasswordPage,
  staticData: { help: passwordHelp },
  beforeLoad: async () => {
    const { data } = await authClient.getSession();
    if (!data) throw redirect({ to: "/entrar" });
  },
});

// Rotas filhas desta exigem sessão; sem sessão, vai para o login. Com senha provisória, primeiro cria a senha.
const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authed",
  beforeLoad: async () => {
    const { data } = await authClient.getSession();
    if (!data) throw redirect({ to: "/entrar" });
    if (data.user.mustChangePassword) throw redirect({ to: "/senha" });
  },
});

const homeRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/",
  component: HomePage,
  staticData: { help: homeHelp },
});

const memberRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/socio/$orgId",
  component: MemberPage,
  staticData: { help: memberHelp },
});

const orgRoute = createRoute({ getParentRoute: () => authedRoute, path: "/sociedades/$orgId", component: OrgLayout });

const orgHomeRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/",
  component: OrgHomePage,
  staticData: { help: orgHomeHelp },
});

const yearRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/parametros",
  component: YearPage,
  staticData: { help: yearHelp },
});

const accountsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/contas",
  component: AccountsPage,
  staticData: { help: accountsHelp },
});

const cashRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/caixa",
  component: CashPage,
  // Atalho de outras telas: ?mes=11 abre o Caixa em novembro.
  validateSearch: (s: Record<string, unknown>): { mes?: number } => {
    const m = Number(s.mes);
    return Number.isInteger(m) && m >= 1 && m <= 12 ? { mes: m } : {};
  },
  staticData: { help: cashHelp },
});

const quickCashRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/caixa/lancamento-rapido",
  component: QuickCashPage,
  // Atalho da atividade: ?atividade=... já vem com a atividade escolhida.
  validateSearch: (s: Record<string, unknown>): { atividade?: string } => (typeof s.atividade === "string" ? { atividade: s.atividade } : {}),
  staticData: { help: quickCashHelp },
});

const monthlyFeesRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/contribuicoes",
  component: MonthlyFeesPage,
  // Atalho da ficha da pessoa: ?pagar=... abre o registro de pagamento dela.
  validateSearch: (s: Record<string, unknown>): { pagar?: string } => (typeof s.pagar === "string" ? { pagar: s.pagar } : {}),
  staticData: { help: monthlyFeesHelp },
});

const boardRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/diretoria",
  component: BoardPage,
  staticData: { help: boardHelp },
});

const registrationsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/fichas",
  component: RegistrationsPage,
  staticData: { help: registrationsHelp },
});

const aciRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/aci",
  component: AciPage,
  staticData: { help: aciHelp },
});

const activitiesRoute = createRoute({ getParentRoute: () => orgRoute, path: "/atividades" });

const activitiesIndexRoute = createRoute({
  getParentRoute: () => activitiesRoute,
  path: "/",
  component: ActivitiesPage,
  staticData: { help: activitiesHelp },
});

const newActivityRoute = createRoute({
  getParentRoute: () => activitiesRoute,
  path: "/nova",
  component: NewActivityPage,
  staticData: { help: activityHelp },
});

const activityRoute = createRoute({
  getParentRoute: () => activitiesRoute,
  path: "/$activityId",
  component: ActivityPage,
  staticData: { help: activityHelp },
});

const reportRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/relatorio",
  component: ReportPage,
  staticData: { help: reportHelp },
});

const grantsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/verbas",
  component: GrantsPage,
  staticData: { help: grantsHelp },
});

const historyRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/historico",
  component: HistoryPage,
  staticData: { help: historyHelp },
});

const peopleRoute = createRoute({ getParentRoute: () => orgRoute, path: "/pessoas" });

const peopleIndexRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/",
  component: PeoplePage,
  staticData: { help: peopleHelp },
});

const newPersonRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/nova",
  component: NewPersonPage,
  staticData: { help: personHelp },
});

const peopleImportRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/importar",
  component: PeopleImportPage,
  staticData: { help: peopleImportHelp },
});

const personRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/$personId",
  component: PersonPage,
  staticData: { help: personHelp },
});

// ---------- Eleições ----------
const electionsRoute = createRoute({ getParentRoute: () => orgRoute, path: "/eleicoes" });
const electionsIndexRoute = createRoute({ getParentRoute: () => electionsRoute, path: "/", component: ElectionsPage, staticData: { help: electionsHelp } });
const electionRoute = createRoute({ getParentRoute: () => electionsRoute, path: "/$electionId", component: ElectionLayout });
const electionPanelRoute = createRoute({ getParentRoute: () => electionRoute, path: "/", component: ElectionPanelPage, staticData: { help: electionPanelHelp } });
const electionSetupRoute = createRoute({ getParentRoute: () => electionRoute, path: "/cadastro", component: ElectionSetupPage, staticData: { help: electionSetupHelp } });
const electionReportRoute = createRoute({ getParentRoute: () => electionRoute, path: "/relatorio", component: ElectionReportPage, staticData: { help: electionReportHelp } });
const electionEventsRoute = createRoute({ getParentRoute: () => electionRoute, path: "/registro", component: ElectionEventsPage, staticData: { help: electionEventsHelp } });
// Telão: fora da sociedade (sem menu), mas exige a sessão da diretoria.
const screenRoute = createRoute({ getParentRoute: () => authedRoute, path: "/telao/$orgId/$electionId", component: ScreenPage, staticData: { bare: true } });
// Votação no celular: sem login, com o código do eleitor.
const voteRoute = createRoute({ getParentRoute: () => rootRoute, path: "/votar", component: VotePage, staticData: { help: voteHelp, bare: true } });

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    loginRoute,
    voteRoute,
    legacyLoginRoute,
    legacyMemberRoute,
    legacyOrgRoute,
    publicFormRoute,
    orgSetupRoute,
    passwordRoute,
    authedRoute.addChildren([
      homeRoute,
      memberRoute,
      screenRoute,
      orgRoute.addChildren([
        orgHomeRoute,
        yearRoute,
        accountsRoute,
        cashRoute,
        quickCashRoute,
        monthlyFeesRoute,
        aciRoute,
        historyRoute,
        grantsRoute,
        reportRoute,
        activitiesRoute.addChildren([activitiesIndexRoute, newActivityRoute, activityRoute]),
        boardRoute,
        registrationsRoute,
        peopleRoute.addChildren([peopleIndexRoute, newPersonRoute, peopleImportRoute, personRoute]),
        electionsRoute.addChildren([electionsIndexRoute, electionRoute.addChildren([electionPanelRoute, electionSetupRoute, electionReportRoute, electionEventsRoute])]),
      ]),
    ]),
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
