import type { HelpTopic } from "./types";

export const homeHelp: HelpTopic = {
  title: "Início",
  purpose: "Visão geral da sociedade: saldo, mensalidades e próximas atividades.",
  steps: [
    "Use o menu para acessar Caixa, Sócios, Atividades e Relatórios.",
    "Em qualquer tela, clique em \"Como funciona esta tela?\" para ver esta ajuda.",
  ],
  glossary: {
    "Sócio ativo": "Sócio que paga mensalidade e entra na base do repasse.",
    "Sócio cooperador": "Sócio que não paga mensalidade.",
    Repasse: "Anuidade enviada à Federação, calculada sobre o salário mínimo do ano.",
  },
};
