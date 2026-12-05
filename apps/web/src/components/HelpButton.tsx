import { useMatches } from "@tanstack/react-router";
import { CircleQuestionMark, X } from "lucide-react";
import { useId, useRef } from "react";

// Gaveta da ajuda: <dialog> nativo dá Esc, foco preso e volta do foco ao botão sem código à mão.
export function HelpButton() {
  const help = [...useMatches()].reverse().find((m) => m.staticData.help)?.staticData.help;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  if (!help) return null;

  return (
    <>
      <button
        type="button"
        className="btn-ghost print:hidden"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <CircleQuestionMark aria-hidden className="size-5" />
        <span className="sm:hidden">Ajuda</span>
        <span className="hidden sm:inline">Como funciona esta tela?</span>
      </button>
      <dialog ref={dialog} className="modal modal-end print:hidden" aria-labelledby={titleId}>
        <div className="modal-box h-dvh max-h-dvh w-full max-w-md text-sm">
          <div className="mb-3 flex items-start justify-between gap-2">
            <h2 id={titleId} className="mt-0">
              {help.title}
            </h2>
            <button
              type="button"
              className="btn-ghost btn-square"
              aria-label="Fechar ajuda"
              onClick={() => dialog.current?.close()}
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <p>{help.purpose}</p>
          {help.steps && (
            <ol className="my-3 list-decimal space-y-1 pl-5">
              {help.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
          {help.glossary && (
            <details className="collapse collapse-arrow mt-4 border border-base-300">
              <summary className="collapse-title font-semibold">Palavras desta tela</summary>
              <dl className="collapse-content space-y-2">
                {Object.entries(help.glossary).map(([term, meaning]) => (
                  <div key={term}>
                    <dt className="font-semibold">{term}</dt>
                    <dd className="text-base-content/70">{meaning}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
        {/* Clique fora fecha. Sem type de propósito: não casa com button[type=submit]. */}
        <form method="dialog" className="modal-backdrop">
          {/* biome-ignore lint/a11y/useButtonType: sem type de propósito, para não casar com button[type=submit]. */}
          <button data-bare>Fechar</button>
        </form>
      </dialog>
    </>
  );
}
