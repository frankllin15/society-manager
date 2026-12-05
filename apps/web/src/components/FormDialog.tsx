import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

/**
 * Formulário ligado a uma linha ou ação, numa janela por cima da página (no celular, encostada embaixo).
 * O <dialog> nativo fecha com Esc e devolve o foco ao botão que abriu.
 */
export function FormDialog({
  title,
  open,
  onClose,
  children,
}: {
  title: ReactNode;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = dialog.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);

  return (
    <dialog ref={dialog} className="modal modal-bottom sm:modal-middle" aria-labelledby={titleId} onClose={onClose}>
      <div className="modal-box">
        <div className="mb-3 flex items-start justify-between gap-2">
          <h2 id={titleId} className="mt-0">
            {title}
          </h2>
          <button type="button" className="btn-ghost btn-square" aria-label="Fechar" onClick={onClose}>
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {/* Só monta aberto: cada vez que abre, o formulário começa limpo. */}
        {open && children}
      </div>
      {/* Clique fora fecha. Sem type de propósito: não casa com button[type=submit]. */}
      <form method="dialog" className="modal-backdrop">
        {/* biome-ignore lint/a11y/useButtonType: sem type de propósito, ver acima. */}
        <button data-bare>Fechar</button>
      </form>
    </dialog>
  );
}
