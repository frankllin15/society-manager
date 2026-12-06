import { useBlocker } from "@tanstack/react-router";
import { useFeedback } from "../components/Feedback";

/** Pergunta antes de sair da tela (ou fechar a aba) com alterações do formulário ainda não salvas. */
export function useUnsavedWarning(dirty: boolean) {
  const { confirm } = useFeedback();
  useBlocker({
    shouldBlockFn: async () =>
      dirty &&
      !(await confirm({
        title: "Sair sem salvar?",
        message: "Há alterações neste formulário que ainda não foram salvas. Se sair agora, elas se perdem.",
        confirmLabel: "Sair sem salvar",
        danger: true,
      })),
    enableBeforeUnload: () => dirty,
  });
}
