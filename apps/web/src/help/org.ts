import type { HelpTopic } from "../app/help";

export const orgHomeHelp: HelpTopic = {
  title: "Início",
  purpose: "Ponto de partida do dia a dia: o que precisa de atenção, atalhos para as tarefas mais comuns e os números do ano.",
  steps: [
    "Sociedade nova? Siga os \"Primeiros passos\" na ordem. O quadro some quando todos estiverem feitos.",
    "Em \"Precisa de atenção\", cada aviso tem um botão que leva direto à tela para resolver.",
    "Os atalhos em \"O que você quer fazer?\" abrem as tarefas mais comuns.",
    "Os números e avisos são do ano escolhido no topo da página.",
  ],
  glossary: {
    "Fechar o mês": "Conferir os lançamentos com o extrato do banco e travar o mês, para ninguém alterar sem querer. Fica no Caixa.",
    "Saída sem comprovante": "Gasto sem nota, recibo ou print anexado. O comprovante protege a diretoria na prestação de contas.",
    "Saldo hoje": "Saldo inicial do ano mais as entradas e menos as saídas até hoje, em todas as contas.",
  },
};

export const yearHelp: HelpTopic = {
  title: "Parâmetros do ano",
  purpose: "Valores decididos em plenária que valem para o ano inteiro. Eles alimentam as contribuições dos sócios, a ACI e os relatórios.",
  steps: [
    "Escolha o ano e preencha os valores. Use vírgula para os centavos (ex.: 1.621,00).",
    "Clique em \"Salvar parâmetros\". Toda alteração fica registrada no histórico, com quem alterou e quando.",
  ],
  glossary: {
    "Contribuição dos sócios": "Mensalidade (valor fixo por mês), anuidade (um pagamento por ano igual ao valor da ACI por sócio) ou sem cobrança. Pode mudar a cada ano; se o ano já tem pagamentos, desfaça-os em Contribuições antes de trocar.",
    "Valor da mensalidade": "Quanto cada sócio ativo paga por mês, quando a contribuição é mensalidade. Definido em plenária.",
    "Salário mínimo": "Salário mínimo nacional do ano. É a base do cálculo da ACI.",
    "% da ACI": "Percentual do salário mínimo pago à Federação por sócio na ACI (ex.: 2% em 2026).",
    ACI: "Anuidade por Contribuição Individual: valor enviado à Federação por sócio, calculado sobre o salário mínimo do ano.",
    "Saldo inicial": "Dinheiro em caixa no começo do ano (saldo final do ano anterior). Não conta como receita.",
  },
};

export const accountsHelp: HelpTopic = {
  title: "Contas",
  purpose: "Lugares onde o dinheiro da sociedade fica guardado. Todo lançamento do caixa pertence a uma conta.",
  steps: [
    "Cadastre cada conta bancária e uma conta para o dinheiro em espécie.",
    "Para renomear, clique em \"Renomear\", edite e confirme com Enter ou no botão. Esc cancela.",
    "Em \"Onde guardar os comprovantes\", escolha entre este computador (entra no backup) e o Google Drive da sociedade. A troca vale só para os próximos comprovantes.",
  ],
  glossary: {
    "Conta bancária": "Conta em banco (ex.: Nubank). O saldo deve bater com o extrato.",
    "Dinheiro em espécie": "Dinheiro físico guardado por alguém da diretoria.",
    "Google Drive": "Os comprovantes vão para uma pasta \"Comprovantes\" na conta Google conectada. O sistema só enxerga os arquivos que ele mesmo criou ali.",
  },
};
