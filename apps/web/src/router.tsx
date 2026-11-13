import { useQuery } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect, useMatch } from "@tanstack/react-router";
import { api, apiError } from "./api";
import { authClient } from "./auth-client";
import { currentYear, OrgYearProvider, useOrgYear, yearOptions } from "./org-year";
import { FeedbackProvider } from "./components/Feedback";
import { pageClass } from "./components/PageHeader";
import { homeHelp } from "./help/home";
import { loginHelp } from "./help/login";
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
import { OrgHomePage } from "./routes/org-home";
import { OrgLayout } from "./routes/org-layout";
import { PeoplePage } from "./routes/people";
import { PeopleImportPage } from "./routes/people-import";
import { NewPersonPage, PersonPage } from "./routes/person";
import { PublicFormPage } from "./routes/public-form";
import { RegistrationsPage } from "./routes/registrations";
import { YearPage } from "./routes/year";



function Shell() {
  // Dentro de uma sociedade, a mesma faixa do topo mostra a sociedade e o ano, que valem para todas as telas dela.
  const orgId = useMatch({ from: "/authed/orgs/$orgId", shouldThrow: false })?.params.orgId;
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

  return (
    <header className="navbar min-h-0 flex-wrap gap-x-4 gap-y-2 border-b border-base-300 bg-base-100 px-4 py-2 lg:px-6 print:hidden">
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        {/* No celular, dentro de uma sociedade, só o nome dela: o do app tomaria três linhas. */}
        <Link to="/" className={`font-bold text-base-content ${orgId ? "hidden text-sm sm:inline" : "text-lg"}`}>Gestão da Sociedade</Link>
        {orgId && (
          <>
            <span aria-hidden="true" className="hidden text-base-content/50 sm:inline">·</span>
            <span className="text-lg font-bold">{orgName ?? "Sociedade"}</span>
            {multipleOrgs && <Link to="/" className="text-sm">Trocar de sociedade</Link>}
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {orgId && (
          <div className="flex items-center gap-2">
            <label htmlFor="org-year" className="m-0">Ano</label>
            <select id="org-year" className="w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-describedby="year-hint">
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
        {session.data && (
          <span className="flex items-center gap-2 text-sm">
            <span className="hidden md:inline">{session.data.user.email}</span>
            <button type="button" className="btn-ghost" onClick={() => authClient.signOut().then(() => window.location.assign("/login"))}>
              Sair
            </button>
          </span>
        )}
      </div>
    </header>
  );
}

const rootRoute = createRootRoute({ component: Shell });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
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

// Rotas filhas desta exigem sessão; sem sessão, vai para o login.
const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authed",
  beforeLoad: async () => {
    const { data } = await authClient.getSession();
    if (!data) throw redirect({ to: "/login" });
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
  path: "/member/$orgId",
  component: MemberPage,
  staticData: { help: memberHelp },
});

const orgRoute = createRoute({ getParentRoute: () => authedRoute, path: "/orgs/$orgId", component: OrgLayout });

const orgHomeRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/",
  component: OrgHomePage,
  staticData: { help: orgHomeHelp },
});

const yearRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/year",
  component: YearPage,
  staticData: { help: yearHelp },
});

const accountsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/accounts",
  component: AccountsPage,
  staticData: { help: accountsHelp },
});

const cashRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/cash",
  component: CashPage,
  // Atalho de outras telas: ?month=11 abre o Caixa em novembro.
  validateSearch: (s: Record<string, unknown>): { month?: number } => {
    const m = Number(s.month);
    return Number.isInteger(m) && m >= 1 && m <= 12 ? { month: m } : {};
  },
  staticData: { help: cashHelp },
});

const quickCashRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/cash/new",
  component: QuickCashPage,
  // Atalho da atividade: ?activityId=... já vem com a atividade escolhida.
  validateSearch: (s: Record<string, unknown>): { activityId?: string } => (typeof s.activityId === "string" ? { activityId: s.activityId } : {}),
  staticData: { help: quickCashHelp },
});

const monthlyFeesRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/monthly-fees",
  component: MonthlyFeesPage,
  // Atalho da ficha da pessoa: ?payFor=... abre o registro de pagamento dela.
  validateSearch: (s: Record<string, unknown>): { payFor?: string } => (typeof s.payFor === "string" ? { payFor: s.payFor } : {}),
  staticData: { help: monthlyFeesHelp },
});

const boardRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/board",
  component: BoardPage,
  staticData: { help: boardHelp },
});

const registrationsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/registrations",
  component: RegistrationsPage,
  staticData: { help: registrationsHelp },
});

const aciRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/aci",
  component: AciPage,
  staticData: { help: aciHelp },
});

const activitiesRoute = createRoute({ getParentRoute: () => orgRoute, path: "/activities" });

const activitiesIndexRoute = createRoute({
  getParentRoute: () => activitiesRoute,
  path: "/",
  component: ActivitiesPage,
  staticData: { help: activitiesHelp },
});

const newActivityRoute = createRoute({
  getParentRoute: () => activitiesRoute,
  path: "/new",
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
  path: "/report",
  component: ReportPage,
  staticData: { help: reportHelp },
});

const grantsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/grants",
  component: GrantsPage,
  staticData: { help: grantsHelp },
});

const historyRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/history",
  component: HistoryPage,
  staticData: { help: historyHelp },
});

const peopleRoute = createRoute({ getParentRoute: () => orgRoute, path: "/people" });

const peopleIndexRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/",
  component: PeoplePage,
  staticData: { help: peopleHelp },
});

const newPersonRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/new",
  component: NewPersonPage,
  staticData: { help: personHelp },
});

const peopleImportRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/import",
  component: PeopleImportPage,
  staticData: { help: peopleImportHelp },
});

const personRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/$personId",
  component: PersonPage,
  staticData: { help: personHelp },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    loginRoute,
    publicFormRoute,
    authedRoute.addChildren([
      homeRoute,
      memberRoute,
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
      ]),
    ]),
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
