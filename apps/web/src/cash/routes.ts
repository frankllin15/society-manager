import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { AccountsPage } from "./accounts";
import { CashPage } from "./cash";
import { accountsHelp, cashHelp, quickCashHelp } from "./help";
import { QuickCashPage } from "./quick";

const cashRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/caixa",
  component: CashPage,
  // Atalho de outras telas: ?mes=11 abre o Caixa em novembro.
  validateSearch: (s: Record<string, unknown>): { mes?: number } => {
    const m = Number(s.mes);
    return Number.isInteger(m) && m >= 1 && m <= 12 ? { mes: m } : {};
  },
  staticData: { help: cashHelp },
});

const quickCashRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/caixa/lancamento-rapido",
  component: QuickCashPage,
  // Atalho da atividade: ?atividade=... já vem com a atividade escolhida.
  validateSearch: (s: Record<string, unknown>): { atividade?: string } =>
    typeof s.atividade === "string" ? { atividade: s.atividade } : {},
  staticData: { help: quickCashHelp },
});

const accountsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/contas",
  component: AccountsPage,
  staticData: { help: accountsHelp },
});

export const cashRoutes = [cashRoute, quickCashRoute, accountsRoute];
