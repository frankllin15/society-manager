import type { HelpTopic } from "../app/help";

export const grantsHelp: HelpTopic = {
  title: "Verbas do Conselho",
  purpose: "Acompanhar cada verba aprovada pelo Conselho: quanto foi recebido, gasto, devolvido e quanto ainda sobra.",
  steps: [
    "Cadastre a verba com a finalidade e o valor aprovado.",
    "No Caixa, ao lançar o recebimento (categoria \"Verba do Conselho\"), escolha a verba na coluna \"Verba\".",
    "Faça o mesmo nos gastos pagos com a verba e numa eventual devolução (categoria \"Devolução ao Conselho\").",
    "Aqui aparecem os totais e os lançamentos ligados. As verbas também entram no relatório anual.",
  ],
  glossary: {
    Recebido: "Soma das entradas ligadas à verba.",
    "A receber": "Valor aprovado que ainda não entrou no caixa.",
    Gasto: "Saídas ligadas à verba, exceto devoluções.",
    Devolvido: "Saídas com a categoria \"Devolução ao Conselho\".",
    "Saldo da verba": "Recebido menos gasto menos devolvido. Negativo quer dizer que o caixa da sociedade cobriu a diferença.",
  },
};
