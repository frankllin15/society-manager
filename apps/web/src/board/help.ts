import type { HelpTopic } from "../app/help";

export const boardHelp: HelpTopic = {
  title: "Diretoria",
  purpose: "Quem faz parte da diretoria em cada ano e, por isso, pode acessar e editar os dados da sociedade.",
  steps: [
    "Escolha o ano: o atual ou o próximo. Depois da eleição, já cadastre a diretoria eleita no ano seguinte.",
    'Antes de incluir alguém, dê acesso à pessoa: em Pessoas, abra a ficha dela e clique em "Gerar acesso". Envie o login e a senha provisória pelo WhatsApp.',
    'Depois, aqui, escolha a pessoa e o cargo e clique em "Incluir na diretoria". O acesso é pelo login e pela senha da própria pessoa.',
    "O acesso de cada membro vale só no ano do mandato. Em janeiro, a diretoria nova assume sozinha.",
    "Para trocar o cargo de alguém (inclusive o seu), escolha o novo cargo na lista. Vale na hora e fica no histórico.",
    "Ninguém pode remover o próprio mandato: peça a outro membro da diretoria.",
  ],
  glossary: {
    Mandato: "O cargo de uma pessoa na diretoria em um ano.",
    Permissões:
      "Todos os membros da diretoria podem fazer todas as ações. Cada alteração fica registrada no histórico, com quem fez.",
  },
};
