import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { AciPage } from "./aci";
import { aciHelp } from "./help";

const aciRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/aci",
  component: AciPage,
  staticData: { help: aciHelp },
});

export const aciRoutes = [aciRoute];
