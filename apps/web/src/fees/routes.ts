import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { MonthlyFeesPage } from "./fees";
import { monthlyFeesHelp } from "./help";

const monthlyFeesRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/contribuicoes",
  component: MonthlyFeesPage,
  // Atalho da ficha da pessoa: ?pagar=... abre o registro de pagamento dela.
  validateSearch: (s: Record<string, unknown>): { pagar?: string } =>
    typeof s.pagar === "string" ? { pagar: s.pagar } : {},
  staticData: { help: monthlyFeesHelp },
});

export const feeRoutes = [monthlyFeesRoute];
