import { createRoute, redirect } from "@tanstack/react-router";
import { authClient } from "../app/auth-client";
import { authedRoute, rootRoute } from "../app/routes";
import { HomePage } from "./home";
import { LoginPage } from "./login";
import { PasswordPage } from "./password";
import { homeHelp, loginHelp, passwordHelp } from "./help";

export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entrar",
  component: LoginPage,
  staticData: { help: loginHelp },
});

// Criar a senha (primeiro acesso) ou trocar. Fora do "authed" para não cair no desvio abaixo.
export const passwordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/senha",
  component: PasswordPage,
  staticData: { help: passwordHelp },
  beforeLoad: async () => {
    const { data } = await authClient.getSession();
    if (!data) throw redirect({ to: "/entrar" });
  },
});

export const homeRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/",
  component: HomePage,
  staticData: { help: homeHelp },
});
