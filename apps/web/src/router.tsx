import { createRootRoute, createRoute, createRouter, Outlet } from "@tanstack/react-router";
import { HelpPanel } from "./components/HelpPanel";
import { homeHelp } from "./help/home";
import { HomePage } from "./routes/home";

const rootRoute = createRootRoute({
  component: () => (
    <div className="layout">
      <Outlet />
      <HelpPanel />
    </div>
  ),
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomePage,
  staticData: { help: homeHelp },
});

export const router = createRouter({ routeTree: rootRoute.addChildren([homeRoute]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
