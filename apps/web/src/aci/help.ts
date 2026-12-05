import type { HelpTopic } from "../app/help";

export const aciHelp: HelpTopic = {
  title: "ACI",
  purpose: "Calcular e registrar o pagamento da ACI (Anuidade por Contribuição Individual) à Federação.",
  steps: [
    "Confira o salário mínimo e o % da ACI do ano em Parâmetros do ano.",
    "Escolha a data de referência: os sócios contados são os ativos nessa data. Ela também é a data do pagamento no Caixa.",
    "Compare as duas bases e o saldo do caixa depois de cada uma. A diretoria escolhe a base conforme a saúde do caixa.",
    'Se faltar dinheiro, peça auxílio ao Conselho: cadastre a verba em Verbas, lance o recebimento no Caixa e, depois de confirmar a ACI, ligue o lançamento dela à verba na coluna "Verba".',
    'Escolha a conta e clique em "Confirmar pagamento". A saída é lançada no Caixa e os números do cálculo ficam guardados.',
    'Se o valor cobrado pela Federação for diferente do calculado (ex.: algum ajuste dela), marque "Usar outro valor". O recomendado é sempre o calculado; o valor calculado continua guardado ao lado do informado.',
    "Se a diferença vier do número de sócios, não digite outro valor: corrija o cadastro em Pessoas (arrolar ou desarrolar) e a ACI será recalculada.",
    'Se confirmou por engano, use "Desfazer confirmação": o lançamento sai do Caixa e dá para confirmar de novo.',
  ],
  glossary: {
    ACI: "Anuidade por Contribuição Individual: valor por sócio pago à Federação, calculado sobre o salário mínimo do ano.",
    Arredondamento:
      "O valor por sócio é arredondado ao real mais próximo (R$ 32,42 → R$ 32,00; R$ 32,50 → R$ 33,00) e só depois multiplicado pelo número de sócios.",
    "Só sócios ativos que contribuíram":
      "Conta os sócios ativos na data que pagaram alguma mensalidade ou anuidade no ano.",
    "Todos os sócios ativos": "Conta todos os sócios ativos na data, tenham pago ou não.",
    "Números guardados":
      "Depois de confirmada, a ACI não muda se o rol ou os parâmetros mudarem. Para recalcular, desfaça e confirme de novo.",
  },
};
