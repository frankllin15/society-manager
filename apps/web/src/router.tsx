import { createRouter } from "@tanstack/react-router";
import { homeRoute, loginRoute, passwordRoute } from "./account/routes";
import { aciRoutes } from "./aci/routes";
import { activityRoutes } from "./activities/routes";
import { authedRoute, legacyRoutes, orgRoute, rootRoute } from "./app/routes";
import { boardRoutes } from "./board/routes";
import { cashRoutes } from "./cash/routes";
import { electionRoutes, screenRoute, voteRoute } from "./elections/routes";
import { feeRoutes } from "./fees/routes";
import { grantRoutes } from "./grants/routes";
import { orgRoutes, orgSetupRoute } from "./org/routes";
import { memberRoute, peopleRoutes, publicFormRoute } from "./people/routes";
import { reportRoutes } from "./report/routes";

// Cada assunto define as suas telas em <assunto>/routes.ts; aqui só se pendura cada uma no seu lugar.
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
        ...orgRoutes,
        ...cashRoutes,
        ...feeRoutes,
        ...aciRoutes,
        ...grantRoutes,
        ...reportRoutes,
        ...activityRoutes,
        ...boardRoutes,
        ...peopleRoutes,
        ...electionRoutes,
      ]),
    ]),
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
