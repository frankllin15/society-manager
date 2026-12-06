import type { HelpTopic } from "../app/help";

export const cashHelp: HelpTopic = {
  title: "Caixa",
  purpose: "Todas as entradas e saídas de dinheiro da sociedade, numa tabela que funciona como uma planilha.",
  steps: [
    "Escolha o mês no topo. O saldo de cada linha considera o ano inteiro, a partir do saldo inicial dos Parâmetros do ano.",
    'Para achar lançamentos, abra "Filtrar lançamentos", logo acima da tabela: busca na descrição, categoria, entrada ou saída, conta, pessoa, atividade, verba e se tem comprovante. Os números do topo continuam sendo do mês; o total do que está filtrado aparece no aviso azul, com "Limpar filtros".',
    "Para lançar, preencha a última linha (em branco) e aperte Enter. A data, a conta e a categoria ficam guardadas para o próximo lançamento.",
    "Para corrigir, clique na célula (ou chegue nela com Tab e aperte Enter), altere e aperte Enter. Esc cancela.",
    "A categoria define se o valor é entrada ou saída.",
    "Mensalidades e anuidades são registradas na tela Contribuições (para ficarem ligadas aos períodos pagos) e aparecem aqui sozinhas.",
    'Para mover dinheiro entre contas (ex.: depositar no banco o dinheiro em espécie), use "Transferir entre contas". Ela aparece como duas linhas e não conta como entrada nem saída.',
    'Se um gasto foi pago em parte com a verba e em parte com outro dinheiro, use "Ações › Dividir em duas partes" na linha: ele vira duas partes com o mesmo comprovante, cada uma com a sua verba.',
    'Na coluna "Verba", ligue o recebimento, os gastos e a devolução de uma verba do Conselho. A execução aparece em Verbas.',
    'Na coluna "Atividade", ligue as compras e contribuições de uma programação (ex.: churrasco da plenária). O resultado aparece na página da atividade.',
    'Use "Ações › Marcar como dinheiro de terceiros" quando o dinheiro só passa pelo caixa, como doações arrecadadas para outra instituição. A linha fica cinza, com o selo "terceiros". Isso se marca depois de lançar, pelo menu Ações da linha.',
    'Para anexar o comprovante (foto ou PDF, até 10 MB), clique em "Anexar" na linha do lançamento. No celular, dá para tirar a foto na hora.',
    'Depois de conferir o mês com o extrato, escolha o mês e clique em "Fechar mês". Para corrigir algo depois, use "Reabrir mês".',
    "Toda alteração e exclusão fica registrada no histórico, com quem fez e quando.",
  ],
  glossary: {
    "Saldo inicial": "Dinheiro em caixa no começo do ano. É cadastrado em Parâmetros do ano e não conta como receita.",
    Resultado: "Entradas menos saídas do período, sem o dinheiro de terceiros.",
    Terceiros:
      "Dinheiro que entra e sai em nome de outra pessoa ou instituição. Aparece no saldo, mas não no resultado.",
    Excluir: "O lançamento some do caixa, mas fica guardado no histórico de alterações.",
    Transferência:
      "Saída de uma conta e entrada em outra, ligadas. Mudar valor ou data em uma muda na outra; excluir uma exclui as duas.",
    "Mês fechado":
      "Mês já conferido. Nada com data nele pode ser lançado, alterado ou excluído (inclusive mensalidades e transferências) até alguém da diretoria reabrir. Comprovantes ainda podem ser anexados.",
  },
};

export const quickCashHelp: HelpTopic = {
  title: "Lançamento rápido",
  purpose:
    "Lançar uma entrada ou saída pelo celular, sem abrir a tabela do Caixa. O lançamento vai para o Caixa como qualquer outro.",
  steps: [
    "Toque em Entrada (dinheiro que chegou) ou Saída (dinheiro que saiu).",
    "Digite o valor, uma descrição curta e escolha a categoria. Use vírgula para os centavos (ex.: 25,50).",
    'Confira a data e a conta e toque em "Lançar".',
    'Depois de lançar, toque em "Anexar foto do comprovante" para fotografar a nota ou o recibo.',
    '"Lançar outro" mantém o tipo, a categoria, a data, a conta, a atividade e a verba, para lançar uma série do mesmo dia. A atividade e a verba aparecem num aviso acima de "Mais detalhes", com o botão para tirá-las.',
    "Para corrigir um lançamento, marcar dinheiro de terceiros ou dividir, use o Caixa.",
  ],
  glossary: {
    Categoria: "O tipo de entrada ou saída (doação, compra, reembolso...). Ela organiza o relatório anual.",
    "Mais detalhes": "Ligações opcionais: a pessoa que pagou ou recebeu, a atividade e a verba do Conselho.",
  },
};

export const accountsHelp: HelpTopic = {
  title: "Contas",
  purpose: "Lugares onde o dinheiro da sociedade fica guardado. Todo lançamento do caixa pertence a uma conta.",
  steps: [
    "Cadastre cada conta bancária e uma conta para o dinheiro em espécie.",
    'Para renomear, clique em "Renomear", edite e confirme com Enter ou no botão. Esc cancela.',
    'Em "Onde guardar os comprovantes", escolha entre este computador (entra no backup) e o Google Drive da sociedade. A troca vale só para os próximos comprovantes.',
  ],
  glossary: {
    "Conta bancária": "Conta em banco (ex.: Nubank). O saldo deve bater com o extrato.",
    "Dinheiro em espécie": "Dinheiro físico guardado por alguém da diretoria.",
    "Google Drive":
      'Os comprovantes vão para uma pasta "Comprovantes" na conta Google conectada. O sistema só enxerga os arquivos que ele mesmo criou ali.',
  },
};
