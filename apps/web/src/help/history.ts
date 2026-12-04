import type { HelpTopic } from "../app/help";

export const historyHelp: HelpTopic = {
  title: "Histórico de alterações",
  purpose: "Tudo o que foi criado, alterado ou excluído na sociedade, com quem fez e quando. É o controle que garante a transparência, já que toda a diretoria pode editar.",
  steps: [
    "Os registros mais recentes aparecem primeiro. Use \"Carregar mais\" para ver os anteriores.",
    "Escolha em \"Mostrar\" o tipo de registro (ex.: Lançamento) para filtrar.",
    "Nas alterações, o valor riscado é o anterior e o outro é o novo.",
    "O histórico não pode ser editado nem apagado por ninguém.",
  ],
  glossary: {
    Ligação: "O registro foi ligado a outro (conta, pessoa, atividade, verba). Abra o registro para ver o nome.",
    Vazio: "O campo estava ou ficou em branco.",
  },
};
