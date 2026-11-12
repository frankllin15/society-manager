import type { HelpTopic } from "./types";

export const boardHelp: HelpTopic = {
  title: "Diretoria",
  purpose: "Quem faz parte da diretoria em cada ano e, por isso, pode acessar e editar os dados da sociedade.",
  steps: [
    "Escolha o ano: o atual ou o próximo. Depois da eleição, já cadastre a diretoria eleita no ano seguinte.",
    "Qualquer membro da diretoria inclui os demais pelo e-mail e cargo. A pessoa recebe um convite por e-mail.",
    "Para entrar, a pessoa acessa o sistema, informa o e-mail e recebe um link de acesso. Não há senha.",
    "O acesso de cada membro vale só no ano do mandato. Em janeiro, a diretoria nova assume sozinha.",
    "Ninguém pode remover o próprio mandato: peça a outro membro da diretoria.",
  ],
  glossary: {
    Mandato: "O cargo de uma pessoa na diretoria em um ano.",
    Permissões: "Todos os membros da diretoria podem fazer todas as ações. Cada alteração fica registrada no histórico, com quem fez.",
  },
};
