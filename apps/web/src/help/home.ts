import type { HelpTopic } from "../app/help";

export const homeHelp: HelpTopic = {
  title: "Início",
  purpose: "Ponto de entrada: as sociedades em que você é da diretoria e, se for sócio, a sua área de sócio.",
  steps: [
    "Use o menu para acessar Caixa, Sócios, Atividades e Relatórios.",
    "Em qualquer tela, clique em \"Como funciona esta tela?\" para ver esta ajuda.",
  ],
  glossary: {
    "Sócio ativo": "Sócio que contribui (mensalidade ou anuidade) e entra na base da ACI.",
    "Sócio cooperador": "Sócio que não paga mensalidade.",
    ACI: "Anuidade por Contribuição Individual: valor enviado à Federação por sócio, calculado sobre o salário mínimo do ano.",
  },
};
