import { useMatches } from "@tanstack/react-router";
import { useId, useState } from "react";

export function HelpPanel() {
  const matches = useMatches();
  const help = [...matches].reverse().find((m) => m.staticData.help)?.staticData.help;
  const [open, setOpen] = useState(false);
  const panelId = useId();

  if (!help) return null;

  return (
    <aside className="help">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        Como funciona esta tela?
      </button>
      {open && (
        <section id={panelId} aria-label={`Ajuda: ${help.title}`}>
          <h2>{help.title}</h2>
          <p>{help.purpose}</p>
          {help.steps && (
            <ol>
              {help.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          )}
          {help.glossary && (
            <dl>
              {Object.entries(help.glossary).map(([term, meaning]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
    </aside>
  );
}
