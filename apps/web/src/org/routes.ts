import { createRoute } from "@tanstack/react-router";
import { orgRoute, rootRoute } from "../app/routes";
import { historyHelp, orgHomeHelp, orgSetupHelp, yearHelp } from "./help";
import { HistoryPage } from "./history";
import { OrgHomePage } from "./home";
import { OrgSetupPage } from "./setup";
import { YearPage } from "./year";

// Criar a sociedade pelo link de uso único (sem login: a conta nasce aqui).
export const orgSetupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/criar-sociedade/$token",
  component: OrgSetupPage,
  staticData: { help: orgSetupHelp },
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

const historyRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/historico",
  component: HistoryPage,
  staticData: { help: historyHelp },
});

export const orgRoutes = [orgHomeRoute, yearRoute, historyRoute];
