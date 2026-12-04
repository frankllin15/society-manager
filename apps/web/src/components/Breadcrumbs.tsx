import type { ReactNode } from "react";

/** Caminho acima do título: a tela de onde se veio (um Link) e a atual. */
export function Breadcrumbs({ parent, current }: { parent: ReactNode; current: ReactNode }) {
  return (
    <div className="breadcrumbs mb-2 py-0 text-sm">
      <ul>
        <li>{parent}</li>
        <li>{current}</li>
      </ul>
    </div>
  );
}
