import { useEffect, useRef, useState, type ReactNode } from "react";

// Célula estilo planilha: mostra o valor; Enter ou clique abre o editor; Enter salva, Esc cancela, sair do campo salva.
export function EditableCell(props: {
  label: string;
  display: ReactNode;
  initial: string;
  onSave: (value: string) => void;
  input?: "text" | "date";
  options?: { value: string; label: string }[];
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
    if (editing) ref.current?.focus();
    else if (refocus.current) {
      refocus.current = false;
      button.current?.focus();
    }
  }, [editing]);

  // Enter e o blur que vem logo depois chamariam commit duas vezes; salva só uma vez por edição.
  const closed = useRef(false);
  const commit = () => {
    if (closed.current) return;
    closed.current = true;
    setEditing(false);
    if (value !== initial) onSave(value);
  };
  const cancel = () => {
    closed.current = true;
    setValue(initial);
    setEditing(false);
  };
  const keys = (e: React.KeyboardEvent) => {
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
        className={`w-full min-h-8 cursor-pointer rounded-none border-0 bg-transparent px-2 py-1 hover:bg-blue-50 ${align === "right" ? "text-right" : "text-left"}`}
      >
        {display}
      </button>
    );
  }

  const common = { ref, "aria-label": label, value, onBlur: commit, onKeyDown: keys, className: "w-full" };
  return options ? (
    <select {...common} onChange={(e) => setValue(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ) : (
    <input {...common} type={input} inputMode={align === "right" ? "decimal" : undefined} onChange={(e) => setValue(e.target.value)} />
  );
}
