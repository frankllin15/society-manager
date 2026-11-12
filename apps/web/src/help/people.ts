import type { HelpTopic } from "./types";

const membershipGlossary = {
  "Sócio ativo": "Paga mensalidade e entra na base do repasse à Federação.",
  "Sócio cooperador": "Participa da sociedade, mas não paga mensalidade.",
  Arrolar: "Registrar a entrada de alguém como sócio, a partir de uma data.",
  Desarrolar: "Registrar a saída de um sócio. O histórico continua guardado.",
  "Não sócio": "Pessoa cadastrada só para participar de atividades (visitantes, convidados).",
};

export const peopleHelp: HelpTopic = {
  title: "Pessoas e sócios",
  purpose: "Cadastro de todas as pessoas da sociedade, sócias ou não. É a base para mensalidades, atividades e estatística.",
  steps: [
    "Use o filtro para ver só ativos, cooperadores, desligados ou não sócios.",
    "Clique no nome para ver os dados e o histórico de vínculo.",
    "Clique em \"Nova pessoa\" para cadastrar alguém.",
  ],
  glossary: membershipGlossary,
};

export const personHelp: HelpTopic = {
  title: "Ficha da pessoa",
  purpose: "Dados cadastrais e histórico de vínculo com a sociedade.",
  steps: [
    "Preencha os dados e clique em \"Salvar\". Os campos de perfil alimentam a estatística do relatório.",
    "Em \"Vínculo\", arrole, mude o tipo (ativo ou cooperador) ou desarrole informando a data.",
    "Mudar o tipo encerra o vínculo atual na data e abre outro. O histórico fica guardado.",
  ],
  glossary: {
    ...membershipGlossary,
    Deficiência: "Dado sensível pela LGPD. Só a diretoria vê.",
  },
};
