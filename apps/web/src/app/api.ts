import type { AppType } from "@sm/api";
import { hc } from "hono/client";

export const api = hc<AppType>("/").api;

/** Qualquer resposta da API; dá nome ao tipo quando a chamada escolhe entre duas rotas. */
export type Reply = { ok: boolean; json(): Promise<unknown> };

/** Resposta da API já conferida: recusa vira Error com a mensagem da tela (apiError); sucesso devolve o JSON tipado. */
export async function ok<R extends Reply>(reply: Promise<R>): Promise<Awaited<ReturnType<Exclude<R, { ok: false }>["json"]>>> {
  const res = await reply;
  if (!res.ok) throw await apiError(res as unknown as Response);
  return res.json() as never;
}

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
  // Erros com texto pronto para a tela (senha fraca, avisos da votação).
  if ("message" in body && typeof body.message === "string") return new Error(body.message);
  const messages: Record<string, string> = {
    unauthenticated: "Sua sessão expirou. Entre novamente.",
    password_change_required: "Antes de continuar, crie a sua senha.",
    wrong_password: "A senha atual não confere.",
    same_password: "A senha nova precisa ser diferente da atual.",
    own_access: "Para trocar a sua própria senha, use \"Trocar senha\" no topo da tela.",
    email_in_use: "O e-mail desta pessoa já é usado pelo acesso de outra pessoa da sociedade. Corrija o e-mail no cadastro.",
    person_without_access: "Esta pessoa ainda não tem acesso. Gere o acesso na ficha dela e depois inclua na diretoria.",
    already_in_board: "Esta pessoa já está na diretoria deste ano.",
    role_taken: "Este cargo já tem alguém na diretoria deste ano. Troque ou remova quem está nele antes.",
    invalid_year: "Só a diretoria do ano atual e a eleita para o próximo podem ser alteradas; as anteriores ficam para consulta.",
    person_has_money: "Esta pessoa tem lançamentos ou contribuições no Caixa, por isso o cadastro não pode ser removido. Se ela saiu da sociedade, use \"Desarrolar\" no vínculo. Se é um cadastro duplicado, mude os lançamentos para o cadastro certo no Caixa e tente de novo.",
    username_taken: "Este login já existe. Escolha outro (ex.: acrescente um número).",
    email_taken: "Este e-mail já tem acesso ao sistema. Deixe em branco ou use outro.",
    invite_invalid: "Este link já foi usado ou venceu. Peça um novo.",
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
