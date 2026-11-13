import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect } from "@tanstack/react-router";
import { authClient } from "./auth-client";
import { FeedbackProvider } from "./components/Feedback";
import { HelpPanel } from "./components/HelpPanel";
import { homeHelp } from "./help/home";
import { loginHelp } from "./help/login";
import { aciHelp } from "./help/aci";
import { memberHelp } from "./help/member";
import { historyHelp } from "./help/history";
import { grantsHelp } from "./help/grants";
import { reportHelp } from "./help/report";
import { activitiesHelp, activityHelp } from "./help/activities";
import { boardHelp } from "./help/board";
import { cashHelp } from "./help/cash";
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
  const session = authClient.useSession();
  return (
    <FeedbackProvider>
      <header className="navbar gap-4 border-b border-base-300 bg-base-100 px-4 print:hidden">
        <Link to="/" className="text-lg font-bold text-base-content no-underline hover:no-underline">Gestão da Sociedade</Link>
        {session.data && (
          <span className="ml-auto flex items-center gap-2 text-sm">
            <span className="hidden sm:inline">{session.data.user.email}</span>
            <button type="button" className="btn-ghost" onClick={() => authClient.signOut().then(() => window.location.assign("/login"))}>
              Sair
            </button>
          </span>
        )}
      </header>
      <div className="mx-auto grid max-w-screen-2xl grid-cols-[minmax(0,1fr)] gap-6 p-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <Outlet />
        </div>
        <HelpPanel />
      </div>
    </FeedbackProvider>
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
  staticData: { help: cashHelp },
});

const monthlyFeesRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/monthly-fees",
  component: MonthlyFeesPage,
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
