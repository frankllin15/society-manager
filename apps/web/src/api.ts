import type { AppType } from "@sm/api";
import { hc } from "hono/client";

export const api = hc<AppType>("/").api;

// Mensagens das respostas de erro da API para a interface.
export async function apiError(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; month?: string; count?: number };
  if (body.error === "month_closed") {
    return new Error(`O mês ${body.month ?? ""} está fechado. Para lançar ou corrigir, reabra o mês no Caixa.`);
  }
  if (body.error === "fee_model_has_payments") {
    return new Error(
      `Este ano já tem ${body.count} período(s) de contribuição pagos no modelo atual. Para trocar o modelo, desfaça esses pagamentos na tela Contribuições (clique no ✓ de cada um) e registre de novo depois da troca.`,
    );
  }
  const messages: Record<string, string> = {
    unauthenticated: "Sua sessão expirou. Entre novamente.",
    forbidden: "Você não tem acesso a esta sociedade neste ano.",
    not_found: "Registro não encontrado.",
    invalid_reference: "Conta ou pessoa inválida para esta sociedade.",
    use_transfer: "Transferências entre contas são lançadas em \"Transferir entre contas\" e só mudam apagando e lançando de novo.",
    transfer_same_account: "As duas pernas da transferência não podem ficar na mesma conta.",
    split_not_allowed: "Transferências, mensalidades e o pagamento da ACI não podem ser divididos.",
    split_total_mismatch: "As partes precisam somar o valor original do lançamento.",
    use_aci: "Este lançamento é o pagamento da ACI. Para mudar, use \"Desfazer confirmação\" na tela ACI.",
    use_monthly_fees: "Mensalidades são registradas na tela Mensalidades, para ficarem ligadas aos meses pagos.",
  };
  return new Error(messages[body.error ?? ""] ?? "Não foi possível concluir. Confira os dados e tente novamente.");
}
