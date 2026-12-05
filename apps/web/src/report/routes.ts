import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { reportHelp } from "./help";
import { ReportPage } from "./report";

const reportRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/relatorio",
  component: ReportPage,
  staticData: { help: reportHelp },
});

export const reportRoutes = [reportRoute];
