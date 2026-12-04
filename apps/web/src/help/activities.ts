import type { HelpTopic } from "../app/help";

const glossary = {
  Recorrente: "Atividade que se repete (EBD semanal, pequenos grupos). No relatório aparece na seção de atividades recorrentes.",
  "Sem cadastro": "Participantes que não estão no cadastro de pessoas. Contam no total, mas sem nome.",
  "Situação no dia": "Para separar sócios de não sócios, vale o vínculo de cada pessoa na data da atividade.",
};

export const activitiesHelp: HelpTopic = {
  title: "Atividades",
  purpose: "O calendário do ano e o registro do que aconteceu em cada programação. É a base do relatório de atividades.",
  steps: [
    "No início do ano, cadastre o calendário em \"Nova atividade\". As futuras aparecem em \"Próximas\".",
    "Depois de cada atividade, abra-a e registre o que aconteceu e quem participou.",
    "Os números de participantes já aparecem na lista.",
    "Em \"Mês\", o calendário aparece em grade, um mês por vez; use as setas para passar de mês. Atividade de vários dias aparece em cada dia, e o dia de hoje fica destacado.",
  ],
  glossary,
};

export const activityHelp: HelpTopic = {
  title: "Atividade",
  purpose: "Dados, presença e dinheiro de uma programação.",
  steps: [
    "Preencha o que aconteceu: quem conduziu, o que foi abordado, destaques. É o texto que vai para o relatório.",
    "Em \"Quem participou\", marque as pessoas e o papel de cada uma. Visitantes podem ser cadastrados na hora em \"Cadastrar e marcar\".",
    "Quem não quis se cadastrar entra só na quantidade de \"outros participantes\".",
    "Clique em \"Salvar presença\" para gravar a lista.",
    "Para ligar compras e contribuições, escolha esta atividade na coluna \"Atividade\" do Caixa. Aqui aparece o resultado.",
    "O quadro \"De onde veio o dinheiro\" separa o que foi pago com verba, com as inscrições e outras entradas da atividade, e o que saiu do caixa da sociedade.",
  ],
  glossary,
};
