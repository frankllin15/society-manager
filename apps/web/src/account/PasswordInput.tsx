import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

/** Campo de senha com "Mostrar": quem digita no celular confere o que escreveu. */
export function PasswordInput(props: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
}) {
  const [show, setShow] = useState(false);
  const hintId = props.hint ? `${props.id}-hint` : undefined;
  return (
    <div className="grid gap-1">
      <label htmlFor={props.id} className="mt-0">
        {props.label}
      </label>
      <div className="join w-full">
        <input
          id={props.id}
          type={show ? "text" : "password"}
          required
          minLength={props.autoComplete === "new-password" ? 8 : undefined}
          autoComplete={props.autoComplete}
          aria-describedby={hintId}
          className="join-item"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        <button
          type="button"
          className="join-item btn-outline min-h-10"
          aria-pressed={show}
          aria-label={`Mostrar ${props.label.toLowerCase()}`}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
        </button>
      </div>
      {props.hint && (
        <p id={hintId} className="text-sm text-base-content/70">
          {props.hint}
        </p>
      )}
    </div>
  );
}
