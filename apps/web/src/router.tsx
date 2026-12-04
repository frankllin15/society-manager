import { createRoute, createRouter, redirect } from "@tanstack/react-router";
import { authClient } from "./app/auth-client";
import { authedRoute, legacyRoutes, orgRoute, rootRoute } from "./app/routes";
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
    ...legacyRoutes,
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
