import type { HelpTopic } from "./types";

export const monthlyFeesHelp: HelpTopic = {
  title: "Contribuições dos sócios",
  purpose: "Quem pagou a contribuição do ano (mensalidade ou anuidade) e o resumo de adimplência que vai para o relatório.",
  steps: [
    "O tipo de contribuição de cada ano (mensalidade, anuidade ou sem cobrança) é escolhido em Parâmetros do ano.",
    "Na tabela, ✓ é pago, ✗ é vencido sem pagamento e – é período em que a pessoa não era sócia ativa.",
    "Clique em \"Registrar pagamento\" na linha da pessoa. Na mensalidade, os meses vencidos e não pagos já vêm marcados.",
    "Para pagamento de casal (um PIX para duas pessoas), escolha a segunda pessoa em \"Pago junto com\".",
    "O valor sugerido é a mensalidade × meses, ou a anuidade, vezes as pessoas. Ajuste se o valor pago foi diferente.",
    "O pagamento vira um lançamento no Caixa. Para desfazer, exclua o lançamento no Caixa: o período volta a ficar em aberto.",
  ],
  glossary: {
    Mensalidade: "Valor fixo por mês para cada sócio ativo, definido em plenária.",
    Anuidade: "Um pagamento por ano, igual ao valor da ACI por sócio (o % do salário mínimo pago à Federação). Vence no primeiro mês em que a pessoa foi sócia ativa.",
    "Sem cobrança": "A sociedade não cobra dos sócios naquele ano. A tela só informa isso.",
    "Pagou metade ou mais": "Na mensalidade, pagou pelo menos 50% dos meses vencidos, mas não todos.",
    Cooperador: "Não contribui. Se um cooperador entregar dinheiro, lance no Caixa como doação.",
  },
};
