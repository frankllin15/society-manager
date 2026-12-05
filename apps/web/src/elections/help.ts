import type { HelpTopic } from "../app/help";

const glossary = {
  Indicação:
    "Etapa antes da votação: cada eleitor presente indica até N nomes para o cargo. Os indicados que aceitarem entram na cédula.",
  Escrutínio: "Cada rodada de votação de um cargo. São no máximo 3.",
  "Maioria absoluta":
    "Mais da metade dos votos apurados, contando os brancos. Vale no 1º e no 2º escrutínio; no 3º, concorrem só os dois mais votados e vence quem tiver mais votos.",
  "Maioria simples": "Vence o mais votado, desde que não haja empate.",
  Presente:
    "Quem entrou com o código ou foi marcado pela mesa. Só presentes indicam e votam, e o andamento conta só eles.",
};

export const electionsHelp: HelpTopic = {
  title: "Eleições",
  purpose: "Organizar a votação da diretoria na assembleia, com os sócios votando pelo celular.",
  steps: [
    'Clique em "Nova eleição", dê um nome e escolha a data de referência: quem é sócio ativo nesta data entra na lista de eleitores.',
    "Os cargos vêm prontos (os da diretoria). Ajuste no Cadastro, se precisar.",
    "No dia, entregue o código de cada eleitor e conduza pelo Painel.",
  ],
  glossary,
};

export const electionPanelHelp: HelpTopic = {
  title: "Painel da eleição",
  purpose:
    "Conduzir a votação: abrir e encerrar cada etapa, registrar os aceites e confirmar os eleitos. A tela se atualiza sozinha.",
  steps: [
    "O quadro do topo mostra o próximo passo e, quando há o que clicar, o botão para dá-lo: abrir indicações, abrir escrutínio, encerrar a etapa ou confirmar o eleito. Só uma etapa fica aberta por vez em toda a eleição.",
    'Os cargos seguem a ordem do Cadastro. O cargo destacado "Em condução" é o do quadro do topo; para pular para outro, clique em "Conduzir este cargo".',
    "Durante as indicações, o quadro mostra quantos presentes já indicaram e quem falta. Depois, encerre.",
    'Pergunte a cada indicado se aceita concorrer e marque Aceitou ou Declinou no cartão do cargo (dá para fazer isso enquanto outro cargo está em votação). Clicar de novo no mesmo botão volta para "sem resposta". Só quem aceitou entra na cédula.',
    'Abra o escrutínio e, quando todos tiverem votado, clique em "Fechar e apurar". Os votos só aparecem depois de apurar. Se alguém venceu pela regra, confirme o eleito (antes, confirme que a pessoa aceitou o cargo); se não, abra o próximo escrutínio.',
    'Errou algo? Em "Mais ações", "Refazer cargo do zero" apaga só aquele cargo.',
    "Conclua a eleição no mesmo ano: o acesso da diretoria vira em 1º de janeiro.",
  ],
  glossary,
};

export const electionSetupHelp: HelpTopic = {
  title: "Cadastro da eleição",
  purpose: "A lista de eleitores com os códigos, e os cargos que serão votados.",
  steps: [
    'A lista vem dos sócios ativos na data de referência. Quem virou sócio depois entra com "Atualizar lista pelo cadastro" (até a votação começar) ou com "Incluir pessoa".',
    "Entregue os códigos na assembleia: entrar com o código já marca a pessoa como presente. Use a planilha, a mensagem do WhatsApp ou clique no código para mostrar em tela cheia. O botão de link copia o link pessoal de cada eleitor, que abre a votação com o código já preenchido.",
    'Desligue "Pode ser votado" para quem vota mas não pode ser eleito.',
    "A diretoria vê os códigos e quem falta votar. Cada ação fica no Registro, com quem fez.",
    "Membro da diretoria sem cadastro de pessoa conduz a eleição, mas não vota.",
  ],
  glossary,
};

export const electionReportHelp: HelpTopic = {
  title: "Relatório da eleição",
  purpose:
    "Documento de apoio com o resultado de cada cargo, para imprimir ou salvar em PDF. Não substitui a ata oficial.",
  steps: ["Preencha o local e a data, marque se quer anexar o registro e clique em Imprimir."],
};

export const electionEventsHelp: HelpTopic = {
  title: "Registro da eleição",
  purpose: "Tudo o que aconteceu na eleição, com hora e quem fez. Nunca mostra em quem cada pessoa votou.",
};

export const voteHelp: HelpTopic = {
  title: "Votação",
  purpose: "Indicar e votar pelo celular, com o código recebido da mesa.",
  steps: [
    "Digite o código de 6 letras e números que a mesa entregou.",
    "Quando a mesa abrir uma etapa, ela aparece aqui sozinha. Marque sua escolha e confirme. Depois de confirmar, não dá para mudar.",
    "Seu voto é secreto: a mesa vê só quem já votou, nunca em quem.",
  ],
};
