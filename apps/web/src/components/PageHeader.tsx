import type { ReactNode } from "react";
import { HelpButton } from "./HelpButton";

/** Largura e margens do conteúdo de toda tela, abaixo do menu. */
export const pageClass = "mx-auto max-w-screen-2xl px-4 py-6 lg:px-6";

/**
 * Título, uma frase de explicação, ajuda e ações sempre no mesmo lugar:
 * título | ajuda na primeira linha, descrição | ações na segunda. No celular as ações descem para baixo da descrição.
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 gap-y-2">
      <h1 className="mb-0">{title}</h1>
      <div className="self-center justify-self-end">
        <HelpButton />
      </div>
      {description && <p className="col-span-2 max-w-prose text-base-content/70 md:col-span-1">{description}</p>}
      {actions && (
        <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-1 md:col-start-2 md:justify-end">
          {actions}
        </div>
      )}
    </header>
  );
}
