import type { HelpTopic } from "./types";

export const monthlyFeesHelp: HelpTopic = {
  title: "Mensalidades",
  purpose: "Quem pagou cada mês do ano e o resumo de adimplência que vai para o relatório.",
  steps: [
    "Na tabela, ✓ é mês pago, ✗ é mês vencido sem pagamento e – é mês em que a pessoa não era sócia ativa.",
    "Clique em \"Registrar pagamento\" na linha da pessoa. Os meses vencidos e não pagos já vêm marcados.",
    "Para pagamento de casal (um PIX para duas pessoas), escolha a segunda pessoa em \"Pago junto com\".",
    "O valor sugerido é a mensalidade do ano vezes os meses marcados. Ajuste se o valor pago foi diferente.",
    "O pagamento vira um lançamento no Caixa. Para desfazer, exclua o lançamento no Caixa: os meses voltam a ficar em aberto.",
  ],
  glossary: {
    "Mês vencido": "Mês até o atual (ou o ano todo, para anos anteriores) em que a pessoa era sócia ativa.",
    "Pagou metade ou mais": "Pagou pelo menos 50% dos meses vencidos, mas não todos.",
    Cooperador: "Não paga mensalidade. Se um cooperador entregar dinheiro, lance no Caixa como doação.",
  },
};
