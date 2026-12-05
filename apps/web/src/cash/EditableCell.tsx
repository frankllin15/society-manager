import { type ReactNode, useEffect, useRef, useState } from "react";

// Célula estilo planilha: mostra o valor; Enter ou clique abre o editor; Enter salva, Esc cancela, sair do campo salva.
export function EditableCell(props: {
  label: string;
  display: ReactNode;
  initial: string;
  onSave: (value: string) => void;
  input?: "text" | "date";
  /** Com group, as opções saem agrupadas (ex.: Entradas e Saídas). */
  options?: { value: string; label: string; group?: string }[];
  align?: "left" | "right";
  /** Só exibe o valor (ex.: lançamento de mês fechado). */
  readOnly?: boolean;
}) {
  const { label, display, initial, onSave, input = "text", options, align = "left", readOnly = false } = props;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement & HTMLSelectElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Depois de Enter ou Esc o foco volta para a célula, para seguir navegando pelo teclado.
  const refocus = useRef(false);

  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      // Abre a lista já no primeiro clique; sem isso a lista de opções pedia um segundo clique.
      try {
        if (ref.current instanceof HTMLSelectElement) ref.current.showPicker();
      } catch {
        // Sem gesto do usuário (ou navegador antigo): fica só com o foco.
      }
    } else if (refocus.current) {
      refocus.current = false;
      button.current?.focus();
    }
  }, [editing]);

  // Enter e o blur que vem logo depois chamariam commit duas vezes; salva só uma vez por edição.
  const closed = useRef(false);
  const commit = (next = value) => {
    if (closed.current) return;
    closed.current = true;
    setEditing(false);
    if (next !== initial) onSave(next);
  };
  const cancel = () => {
    closed.current = true;
    setValue(initial);
    setEditing(false);
  };
  const keys = (e: React.KeyboardEvent) => {
    // Teclas dentro da lista aberta do select (opção em foco) são da lista: Enter escolhe, Esc fecha.
    if (e.target !== e.currentTarget) return;
    if (e.key !== "Enter" && e.key !== "Escape") return;
    // Sem isso, o mesmo Enter "clica" na célula que recebe o foco e reabre o editor.
    e.preventDefault();
    refocus.current = true;
    if (e.key === "Enter") commit();
    else cancel();
  };

  if (readOnly) {
    return <span className={`block px-2 py-1 ${align === "right" ? "text-right" : ""}`}>{display}</span>;
  }

  if (!editing) {
    return (
      <button
        ref={button}
        type="button"
        aria-label={`${label}: editar`}
        onClick={() => {
          closed.current = false;
          setValue(initial);
          setEditing(true);
        }}
        data-bare
        className={`w-full min-h-8 cursor-pointer rounded-none border-0 bg-transparent px-2 py-1 hover:bg-primary/10 ${align === "right" ? "text-right" : "text-left"}`}
      >
        {display}
      </button>
    );
  }

  // No select do daisyUI 5.8 (appearance: base-select), abrir a lista leva o foco para uma opção dentro do próprio select: isso não é sair do campo.
  const onBlur = (e: React.FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget)) commit();
  };
  const common = { ref, "aria-label": label, value, onBlur, onKeyDown: keys };
  return options ? (
    // Escolher na lista já salva, como Enter: a lista fechada não deixa claro que falta sair do campo.
    <select
      {...common}
      className="select-sm"
      onChange={(e) => {
        refocus.current = true;
        commit(e.target.value);
      }}
    >
      {optionList(options)}
    </select>
  ) : (
    <input
      {...common}
      className="input-sm"
      type={input}
      inputMode={align === "right" ? "decimal" : undefined}
      onChange={(e) => setValue(e.target.value)}
    />
  );
}

/** Opções do select, em grupos quando elas trazem group. */
export function optionList(options: { value: string; label: string; group?: string }[]) {
  const render = (list: typeof options) =>
    list.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ));
  if (!options.some((o) => o.group)) return render(options);
  return [...Map.groupBy(options, (o) => o.group ?? "")].map(([group, list]) => (
    <optgroup key={group} label={group}>
      {render(list)}
    </optgroup>
  ));
}
