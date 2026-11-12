import { createRootRoute, createRoute, createRouter, Outlet, redirect } from "@tanstack/react-router";
import { authClient } from "./auth-client";
import { HelpPanel } from "./components/HelpPanel";
import { homeHelp } from "./help/home";
import { loginHelp } from "./help/login";
import { HomePage } from "./routes/home";
import { LoginPage } from "./routes/login";

const rootRoute = createRootRoute({
  component: () => (
    <div className="layout">
      <Outlet />
      <HelpPanel />
    </div>
  ),
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
  staticData: { help: loginHelp },
});

// Rotas filhas desta exigem sessão; sem sessão, vai para o login.
const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authed",
  beforeLoad: async () => {
    const { data } = await authClient.getSession();
    if (!data) throw redirect({ to: "/login" });
  },
});

const homeRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/",
  component: HomePage,
  staticData: { help: homeHelp },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([loginRoute, authedRoute.addChildren([homeRoute])]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
