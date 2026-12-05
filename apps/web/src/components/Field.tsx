import { cloneElement, createElement, type ReactElement, type ReactNode } from "react";

/** Rótulo sempre à vista, o campo e uma dica abaixo, ligada ao campo para o leitor de tela. */
export function Field(props: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const { id, label, hint, className = "", children } = props;
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={`grid content-start gap-1 ${className}`}>
      <label htmlFor={id} className="mt-0">
        {label}
      </label>
      {cloneElement(children, { id, "aria-describedby": hintId })}
      {hint && (
        <p id={hintId} className="text-sm text-base-content/70">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Erros de validação do formulário, juntos num aviso só. */
export function FormErrors({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <div role="alert" className="alert alert-error alert-soft">
      <ul className="list-disc pl-5">
        {messages.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </div>
  );
}

/** Grupo de campos em duas colunas a partir do tablet. */
export const fieldsetClass = "fieldset grid gap-x-4 gap-y-3 text-base md:grid-cols-2";

/**
 * Primeiro filho de um <select> com nomes longos (pessoa, atividade, verba): corta o texto com "…" antes da seta.
 * O select do daisyUI 5.8 usa appearance: base-select, e sem o <selectedcontent> o texto passa por baixo da seta.
 */
export const selectedValue = (
  <button type="button" data-bare>
    {createElement("selectedcontent")}
  </button>
);
