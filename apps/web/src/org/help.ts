import type { HelpTopic } from "../app/help";

export const orgHomeHelp: HelpTopic = {
  title: "Início",
  purpose:
    "Ponto de partida do dia a dia: o que precisa de atenção, atalhos para as tarefas mais comuns e os números do ano.",
  steps: [
    'Sociedade nova? Siga os "Primeiros passos" na ordem. O quadro some quando todos estiverem feitos.',
    'Em "Precisa de atenção", cada aviso tem um botão que leva direto à tela para resolver.',
    'Os atalhos em "O que você quer fazer?" abrem as tarefas mais comuns.',
    "Os números e avisos são do ano escolhido no topo da página.",
  ],
  glossary: {
    "Fechar o mês":
      "Conferir os lançamentos com o extrato do banco e travar o mês, para ninguém alterar sem querer. Fica no Caixa.",
    "Saída sem comprovante":
      "Gasto sem nota, recibo ou print anexado. O comprovante protege a diretoria na prestação de contas.",
    "Saldo hoje": "Saldo inicial do ano mais as entradas e menos as saídas até hoje, em todas as contas.",
  },
};

export const yearHelp: HelpTopic = {
  title: "Parâmetros do ano",
  purpose:
    "Valores decididos em plenária que valem para o ano inteiro. Eles alimentam as contribuições dos sócios, a ACI e os relatórios.",
  steps: [
    "Escolha o ano e preencha os valores. Use vírgula para os centavos (ex.: 1.621,00).",
    'Clique em "Salvar parâmetros". Toda alteração fica registrada no histórico, com quem alterou e quando.',
  ],
  glossary: {
    "Contribuição dos sócios":
      "Mensalidade (valor fixo por mês), anuidade (um pagamento por ano igual ao valor da ACI por sócio) ou sem cobrança. Pode mudar a cada ano; se o ano já tem pagamentos, desfaça-os em Contribuições antes de trocar.",
    "Valor da mensalidade":
      "Quanto cada sócio ativo paga por mês, quando a contribuição é mensalidade. Definido em plenária.",
    "Salário mínimo": "Salário mínimo nacional do ano. É a base do cálculo da ACI.",
    "% da ACI": "Percentual do salário mínimo pago à Federação por sócio na ACI (ex.: 2% em 2026).",
    ACI: "Anuidade por Contribuição Individual: valor enviado à Federação por sócio, calculado sobre o salário mínimo do ano.",
    "Saldo inicial": "Dinheiro em caixa no começo do ano (saldo final do ano anterior). Não conta como receita.",
  },
};

export const orgSetupHelp: HelpTopic = {
  title: "Criar a sociedade",
  purpose: "Cadastrar uma sociedade nova no sistema. Qualquer pessoa pode criar a sua.",
  steps: [
    "Digite o nome da sociedade, o seu nome, o login que você quer usar e a senha.",
    "O e-mail é opcional: com ele, dá para entrar pelo link se esquecer a senha.",
    'Ao clicar em "Criar sociedade", você entra como presidente do ano e vê os primeiros passos.',
    "Se a sociedade já existe no sistema, não crie outra: peça à diretoria dela o seu acesso.",
  ],
};

export const historyHelp: HelpTopic = {
  title: "Histórico de alterações",
  purpose:
    "Tudo o que foi criado, alterado ou excluído na sociedade, com quem fez e quando. É o controle que garante a transparência, já que toda a diretoria pode editar.",
  steps: [
    'Os registros mais recentes aparecem primeiro. Use "Carregar mais" para ver os anteriores.',
    'Escolha em "Mostrar" o tipo de registro (ex.: Lançamento) para filtrar.',
    "Nas alterações, o valor riscado é o anterior e o outro é o novo.",
    "O histórico não pode ser editado nem apagado por ninguém.",
  ],
  glossary: {
    Ligação: "O registro foi ligado a outro (conta, pessoa, atividade, verba). Abra o registro para ver o nome.",
    Vazio: "O campo estava ou ficou em branco.",
  },
};
