import type { HelpTopic } from "./types";

export const orgHomeHelp: HelpTopic = {
  title: "Painel da sociedade",
  purpose: "Ponto de partida da gestão da sociedade no ano do seu mandato.",
  steps: [
    "No início do ano, registre os parâmetros decididos em plenária em \"Parâmetros do ano\".",
    "Cadastre as contas onde o dinheiro fica (banco e espécie) em \"Contas\".",
    "Cadastre os sócios e demais participantes em \"Pessoas\".",
  ],
};

export const yearHelp: HelpTopic = {
  title: "Parâmetros do ano",
  purpose: "Valores decididos em plenária que valem para o ano inteiro. Eles alimentam mensalidades, repasse e relatórios.",
  steps: [
    "Escolha o ano e preencha os valores. Use vírgula para os centavos (ex.: 1.621,00).",
    "Clique em \"Salvar\". Toda alteração fica registrada no histórico, com quem alterou e quando.",
    "Só o presidente e o tesoureiro podem salvar.",
  ],
  glossary: {
    "Valor da mensalidade": "Quanto cada sócio ativo paga por mês. Definido em plenária.",
    "Salário mínimo": "Salário mínimo nacional do ano. É a base do cálculo do repasse à Federação.",
    "% do repasse": "Percentual do salário mínimo repassado por sócio (ex.: 2% em 2026).",
    "Saldo inicial": "Dinheiro em caixa no começo do ano (saldo final do ano anterior). Não conta como receita.",
  },
};

export const accountsHelp: HelpTopic = {
  title: "Contas",
  purpose: "Lugares onde o dinheiro da sociedade fica guardado. Todo lançamento do caixa pertence a uma conta.",
  steps: [
    "Cadastre cada conta bancária e uma conta para o dinheiro em espécie.",
    "Para renomear, clique em \"Renomear\", edite e confirme com Enter ou no botão. Esc cancela.",
  ],
  glossary: {
    "Conta bancária": "Conta em banco (ex.: Nubank). O saldo deve bater com o extrato.",
    "Dinheiro em espécie": "Dinheiro físico guardado por alguém da diretoria.",
  },
};
