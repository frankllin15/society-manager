import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { ReportPage } from "./report";
import { reportHelp } from "./help";

const reportRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/relatorio",
  component: ReportPage,
  staticData: { help: reportHelp },
});

export const reportRoutes = [reportRoute];
