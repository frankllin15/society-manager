import { createRoute } from "@tanstack/react-router";
import { authedRoute, orgRoute, rootRoute } from "../app/routes";
import { ElectionsPage } from "./elections";
import {
  electionEventsHelp,
  electionPanelHelp,
  electionReportHelp,
  electionSetupHelp,
  electionsHelp,
  voteHelp,
} from "./help";
import { ElectionLayout } from "./layout";
import { ElectionPanelPage } from "./panel";
import { ElectionEventsPage, ElectionReportPage } from "./report";
import { ScreenPage } from "./screen";
import { ElectionSetupPage } from "./setup";
import { VotePage } from "./vote";

// ---------- Eleições ----------
const electionsRoute = createRoute({ getParentRoute: () => orgRoute, path: "/eleicoes" });

const electionsIndexRoute = createRoute({
  getParentRoute: () => electionsRoute,
  path: "/",
  component: ElectionsPage,
  staticData: { help: electionsHelp },
});

const electionRoute = createRoute({
  getParentRoute: () => electionsRoute,
  path: "/$electionId",
  component: ElectionLayout,
});

const electionPanelRoute = createRoute({
  getParentRoute: () => electionRoute,
  path: "/",
  component: ElectionPanelPage,
  staticData: { help: electionPanelHelp },
});

const electionSetupRoute = createRoute({
  getParentRoute: () => electionRoute,
  path: "/cadastro",
  component: ElectionSetupPage,
  staticData: { help: electionSetupHelp },
});

const electionReportRoute = createRoute({
  getParentRoute: () => electionRoute,
  path: "/relatorio",
  component: ElectionReportPage,
  staticData: { help: electionReportHelp },
});

const electionEventsRoute = createRoute({
  getParentRoute: () => electionRoute,
  path: "/registro",
  component: ElectionEventsPage,
  staticData: { help: electionEventsHelp },
});

// Telão: fora da sociedade (sem menu), mas exige a sessão da diretoria.
export const screenRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/telao/$orgId/$electionId",
  component: ScreenPage,
  staticData: { bare: true },
});

// Votação no celular: sem login, com o código do eleitor.
export const voteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/votar",
  component: VotePage,
  staticData: { help: voteHelp, bare: true },
});

export const electionRoutes = [
  electionsRoute.addChildren([
    electionsIndexRoute,
    electionRoute.addChildren([electionPanelRoute, electionSetupRoute, electionReportRoute, electionEventsRoute]),
  ]),
];
