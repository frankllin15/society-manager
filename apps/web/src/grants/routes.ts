import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { GrantsPage } from "./grants";
import { grantsHelp } from "./help";

const grantsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/verbas",
  component: GrantsPage,
  staticData: { help: grantsHelp },
});

export const grantRoutes = [grantsRoute];
