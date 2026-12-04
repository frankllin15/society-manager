import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { ActivitiesPage } from "./activities";
import { ActivityPage, NewActivityPage } from "./activity";
import { activitiesHelp, activityHelp } from "./help";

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

export const activityRoutes = [activitiesRoute.addChildren([activitiesIndexRoute, newActivityRoute, activityRoute])];
