import type { HelpTopic } from "../app/help";

export const reportHelp: HelpTopic = {
  title: "Relatório anual",
  purpose: "O relatório de fim de ano montado a partir dos dados do sistema: diretoria, atividades, estatística, finanças, contribuições e ACI.",
  steps: [
    "Escolha o ano e a data \"Dados até\" (ex.: o dia da 3ª Plenária). Tudo é calculado até essa data.",
    "Escreva o \"Alvo estabelecido\" e as \"Considerações finais\" e clique em \"Salvar textos\". O restante é preenchido sozinho.",
    "Se algo estiver errado, corrija na tela de origem (Atividades, Pessoas, Caixa…) e volte: o relatório se atualiza.",
    "Marque \"Incluir lançamentos detalhados\" para anexar todos os lançamentos por mês, como no relatório financeiro.",
    "Clique em \"Imprimir / salvar PDF\" e escolha \"Salvar como PDF\" no destino da impressão.",
  ],
  glossary: {
    "Dados até": "Data de corte. Sócios, atividades e lançamentos posteriores ficam de fora.",
    "Não sócios": "Participantes sem vínculo de sócio no dia da atividade, incluindo os sem cadastro.",
    Resultado: "Receitas menos despesas do período, sem transferências entre contas e sem valores de terceiros.",
    "Não informado": "Pessoas com o campo em branco no cadastro. Complete pela ficha da pessoa ou pela ficha cadastral.",
  },
};
