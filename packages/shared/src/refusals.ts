// As recusas que a API pode dar e o texto de cada uma na tela. A API só recusa com estes códigos (refuse) e a web só
// traduz por aqui (apiError): código sem texto não compila. Um código, um texto; se a tela precisa dizer outra coisa,
// é outro código. A recusa com dados recebe o corpo da resposta, que leva os dados ao lado de { error }.

type Details = { details: string[] };
const listed =
  (text: string) =>
  ({ details }: Details) =>
    `${text}: ${details.join(", ")}.`;

const refusalTexts = {
  // Acesso e conta
  unauthenticated: "Sua sessão expirou. Entre novamente.",
  forbidden: "Você não tem acesso a esta sociedade neste ano.",
  password_change_required: "Antes de continuar, crie a sua senha.",
  wrong_password: "A senha atual não confere.",
  same_password: "A senha nova precisa ser diferente da atual.",
  weak_password: ({ message }: { message: string }) => message,
  own_access: 'Para trocar a sua própria senha, use "Trocar senha" no topo da tela.',
  email_in_use:
    "O e-mail desta pessoa já é usado pelo acesso de outra pessoa da sociedade. Corrija o e-mail no cadastro.",
  username_taken: "Este login já existe. Escolha outro (ex.: acrescente um número).",
  email_taken: "Este e-mail já tem acesso ao sistema. Deixe em branco ou use outro.",
  too_many_requests: "Muitos envios em pouco tempo. Tente de novo em alguns minutos.",

  // Geral
  not_found: "Registro não encontrado.",
  invalid_reference: "Conta ou pessoa inválida para esta sociedade.",
  /** Texto pronto escrito ao lado da regra (condução da Mesa). */
  notice: ({ message }: { message: string }) => message,

  // Diretoria
  already_in_board: "Esta pessoa já tem um cargo na diretoria deste ano.",
  role_taken: "Este cargo já tem alguém na diretoria deste ano. Troque ou remova quem está nele antes.",
  invalid_year: "Só a diretoria do ano atual e a do próximo podem ser alteradas; as anteriores ficam para consulta.",
  cannot_remove_self: "Você não pode remover o próprio mandato.",

  // Atividades
  not_a_meeting_date: "Só dá para registrar presentes nos dias de encontro da atividade que já chegaram.",

  // Pessoas
  person_has_money:
    'Esta pessoa tem lançamentos ou contribuições no Caixa, por isso o cadastro não pode ser removido. Se ela saiu da sociedade, use "Desarrolar" no vínculo. Se é um cadastro duplicado, mude os lançamentos para o cadastro certo no Caixa e tente de novo.',
  person_in_board:
    "Esta pessoa tem cargo na diretoria. Remova o cargo em Configurações › Diretoria antes de remover o cadastro.",
  membership_unchanged: "A pessoa já tem esse tipo de vínculo.",
  membership_date_conflict: "A data precisa ser depois do início do vínculo atual e de qualquer vínculo anterior.",
  form_closed: "Este link de ficha não está mais ativo. Peça um link novo à diretoria.",

  // Caixa
  custom_category_taken: "Já existe uma categoria própria com esse nome.",
  account_has_balance:
    "Esta conta ainda tem saldo. Transfira o dinheiro para outra conta antes de desativar: assim o saldo não some das listas.",
  month_closed: ({ month }: { month: string }) =>
    `O mês ${month} está fechado. Para lançar ou corrigir, reabra o mês no Caixa.`,
  month_already_closed: "Este mês já está fechado.",
  use_transfer:
    'Transferências entre contas são lançadas em "Transferir entre contas" e só mudam apagando e lançando de novo.',
  direction_change:
    "A categoria nova precisa ser do mesmo tipo (entrada ou saída). Se o lançamento foi feito do lado errado, exclua e lance de novo.",
  transfer_same_account: "As duas pernas da transferência não podem ficar na mesma conta.",
  split_not_allowed: "Transferências, mensalidades e o pagamento da ACI não podem ser divididos.",
  split_total_mismatch: "As partes precisam somar o valor original do lançamento.",
  use_aci: 'Este lançamento é o pagamento da ACI. Para mudar, use "Desfazer confirmação" na tela ACI.',
  use_monthly_fees: "Mensalidades são registradas na tela Mensalidades, para ficarem ligadas aos meses pagos.",
  attachment_type: "Envie uma foto (JPG, PNG, WEBP, HEIC) ou um PDF.",
  attachment_too_large: "O arquivo passa de 10 MB.",
  invalid_upload: "Não foi possível ler o arquivo. Escolha o arquivo de novo.",
  drive_not_configured: "O Google Drive não está configurado neste servidor. Fale com quem administra o sistema.",
  drive_unavailable:
    "Não foi possível falar com o Google Drive. Tente de novo; se continuar, conecte o Drive de novo na tela Contas.",

  // Contribuições
  fee_already_paid: listed("Já está pago"),
  fee_not_active: listed("A pessoa não era sócia ativa neste período (de cooperador, lance como doação no Caixa)"),
  fees_disabled: listed("A sociedade não cobra contribuição dos sócios no ano"),
  fee_model_has_payments: ({ count }: { count: number }) =>
    `Este ano já tem ${count} período(s) de contribuição pagos no modelo atual. Para trocar o modelo, desfaça esses pagamentos na tela Contribuições (clique no ✓ de cada um) e registre de novo depois da troca.`,

  // ACI
  aci_already_confirmed: "A ACI deste ano já foi confirmada. Para mudar, desfaça a confirmação primeiro.",
  aci_no_params: "Cadastre o salário mínimo e o % da ACI em Parâmetros do ano.",
  aci_no_members: "Não há sócios nesta base na data escolhida.",
  aci_date_outside_year: "A data do pagamento precisa estar dentro do ano da ACI.",

  // Votação (o eleitor, pelo código)
  voter_unknown: "Não encontramos esse código. Confira as letras e números e tente de novo.",
  too_many_codes: "Muitas tentativas com código errado. Espere alguns minutos e tente de novo.",
  vote_closed:
    "Esta etapa foi encerrada pela mesa antes do seu envio chegar, por isso ele não foi contado. Aguarde a próxima etapa.",
  vote_candidate: "Essa opção não está mais disponível. Escolha de novo.",
  vote_limit: "Você marcou mais nomes do que o permitido. Escolha de novo.",
  vote_absent:
    "A mesa registrou você como ausente, por isso o envio não foi contado. Procure a mesa para confirmar sua presença.",
  vote_duplicate: "Seu envio nesta etapa já tinha sido registrado. Não é preciso enviar de novo.",
} satisfies Record<string, string | ((extra: never) => string)>;

export type RefusalCode = keyof typeof refusalTexts;

/** Os dados que a recusa leva junto (ex.: o mês fechado); undefined quando só o código basta. */
export type RefusalExtra<C extends RefusalCode> = (typeof refusalTexts)[C] extends (extra: infer E) => string
  ? E
  : undefined;

/** O texto da recusa para a tela, a partir do corpo { error, ...dados }; undefined se não é uma recusa conhecida. */
export function refusalMessage(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const code = (body as { error?: unknown }).error;
  if (typeof code !== "string" || !Object.hasOwn(refusalTexts, code)) return undefined;
  const text = refusalTexts[code as RefusalCode];
  return typeof text === "string" ? text : (text as (extra: object) => string)(body);
}
