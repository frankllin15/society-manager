import { Info } from "lucide-react";
import { type ReactNode, useState } from "react";

/** Números de resumo lado a lado no desktop e empilhados no celular. */
export function StatGrid({ children }: { children: ReactNode }) {
  // overflow-visible: o daisyUI põe rolagem no stats, que cortaria a dica dos números.
  return (
    <dl className="stats stats-vertical w-full overflow-visible border border-base-300 bg-base-100 lg:stats-horizontal">
      {children}
    </dl>
  );
}

export function Stat(props: { label: ReactNode; value: ReactNode; tone?: string; note?: ReactNode; tip?: string }) {
  const [tipOpen, setTipOpen] = useState(false);
  // A dica se centraliza no rótulo inteiro (largura do quadro), e não no ícone: perto da borda da tela ela seria cortada.
  // Fica acima, para não cobrir o número. O daisyUI abre no hover e no foco pelo teclado; o clique cobre o toque no celular, onde não existe hover.
  const tip = props.tip ? `tooltip z-10 ${tipOpen ? "tooltip-open" : ""}` : "";
  return (
    <div className="stat">
      <dt className={`stat-title flex items-center gap-1 whitespace-normal ${tip}`} data-tip={props.tip}>
        {props.label}
        {props.tip && (
          <button
            type="button"
            data-bare
            aria-label={props.tip}
            className="flex cursor-help rounded-full text-base-content/60 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => setTipOpen(!tipOpen)}
            onBlur={() => setTipOpen(false)}
          >
            <Info aria-hidden className="size-4" />
          </button>
        )}
      </dt>
      <dd className={`stat-value text-2xl tabular-nums ${props.tone ?? ""}`}>{props.value}</dd>
      {props.note && <dd className="stat-desc whitespace-normal">{props.note}</dd>}
    </div>
  );
}
