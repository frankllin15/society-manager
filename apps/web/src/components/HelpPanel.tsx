import { useMatches } from "@tanstack/react-router";
import { useId, useState } from "react";

export function HelpPanel() {
  const matches = useMatches();
  const help = [...matches].reverse().find((m) => m.staticData.help)?.staticData.help;
  const [open, setOpen] = useState(false);
  const panelId = useId();

  if (!help) return null;

  return (
    <aside className="max-w-sm text-sm print:hidden">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        Como funciona esta tela?
      </button>
      {open && (
        <section id={panelId} aria-label={`Ajuda: ${help.title}`} className="mt-3 rounded-box border border-base-300 bg-base-100 p-4">
          <h2 className="mt-0">{help.title}</h2>
          <p>{help.purpose}</p>
          {help.steps && (
            <ol className="my-3 list-decimal space-y-1 pl-5">
              {help.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          )}
          {help.glossary && (
            <dl className="space-y-2">
              {Object.entries(help.glossary).map(([term, meaning]) => (
                <div key={term}>
                  <dt className="font-semibold">{term}</dt>
                  <dd className="text-base-content/70">{meaning}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
    </aside>
  );
}
