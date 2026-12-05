import { X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

type ToastKind = "success" | "error" | "info";
export type ConfirmRequest = { title?: string; message: string; confirmLabel?: string; danger?: boolean };

const FeedbackContext = createContext<{
  toast: (text: string, kind?: ToastKind) => void;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
} | null>(null);

/** Avisos depois de uma ação e confirmação antes de uma ação que não dá para desfazer facilmente. */
export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error("useFeedback fora do FeedbackProvider");
  return ctx;
}

const alertClass: Record<ToastKind, string> = { success: "alert-success", error: "alert-error", info: "alert-info" };

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; text: string; kind: ToastKind }[]>([]);
  const [request, setRequest] = useState<(ConfirmRequest & { resolve: (ok: boolean) => void }) | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const nextId = useRef(0);
  const titleId = useId();

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (text: string, kind: ToastKind = "success") => {
      const id = ++nextId.current;
      setToasts((all) => [...all, { id, text, kind }]);
      setTimeout(() => dismiss(id), 6000);
    },
    [dismiss],
  );
  const confirm = useCallback(
    (r: ConfirmRequest) => new Promise<boolean>((resolve) => setRequest({ ...r, resolve })),
    [],
  );
  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  // O <dialog> nativo prende o foco na janela e fecha com Esc.
  useEffect(() => {
    if (request && !dialog.current?.open) dialog.current?.showModal();
  }, [request]);

  const answer = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
    dialog.current?.close();
  };

  return (
    <FeedbackContext value={value}>
      {children}
      <dialog ref={dialog} className="modal" aria-labelledby={titleId} onClose={() => request && answer(false)}>
        <div className="modal-box">
          <h2 id={titleId} className="mt-0">
            {request?.title ?? "Confirme, por favor"}
          </h2>
          <p>{request?.message}</p>
          <div className="modal-action">
            {/* Cancelar vem com o foco: Enter por engano não executa a ação. */}
            <button type="button" autoFocus onClick={() => answer(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className={request?.danger ? "btn-error" : "btn-primary"}
              onClick={() => answer(true)}
            >
              {request?.confirmLabel ?? "Confirmar"}
            </button>
          </div>
        </div>
      </dialog>
      <div aria-live="polite" className="toast toast-end z-50 print:hidden">
        {toasts.map((t) => (
          <div key={t.id} className={`alert ${alertClass[t.kind]} max-w-sm shadow`}>
            <span>{t.text}</span>
            <button
              type="button"
              className="btn-ghost btn-xs min-h-0 text-current"
              aria-label="Fechar aviso"
              onClick={() => dismiss(t.id)}
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </FeedbackContext>
  );
}
