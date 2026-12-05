import { useMutation } from "@tanstack/react-query";
import { type ConfirmRequest, useFeedback } from "../components/Feedback";
import { ok, type Reply } from "./api";

export type Action = { call: () => Promise<Reply>; ok: string; confirm?: ConfirmRequest };

/**
 * A ação de um botão: pergunta antes (se confirm), chama a API, avisa o resultado e a tela se atualiza sozinha
 * (toda gravação invalida as consultas, ver main.tsx). Com setError, o erro aparece na tela e some quando der certo;
 * sem ele, o erro vira aviso.
 */
export function useAction(setError?: (message: string | null) => void) {
  const { toast, confirm } = useFeedback();
  const action = useMutation({
    mutationFn: async ({ call }: Action) => {
      await ok(call());
    },
    onSuccess: (_, a) => {
      setError?.(null);
      toast(a.ok);
    },
    onError: (e: Error) => (setError ? setError(e.message) : toast(e.message, "error")),
  });
  /** then: o que a tela faz depois de dar certo (fechar a janela, navegar). */
  const run = (a: Action, then?: { onSuccess: () => void }) => {
    void (async () => {
      if (!a.confirm || (await confirm(a.confirm))) action.mutate(a, then);
    })();
  };
  return { run, isPending: action.isPending };
}
