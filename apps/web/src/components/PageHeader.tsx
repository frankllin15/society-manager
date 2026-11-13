import type { ReactNode } from "react";
import { HelpButton } from "./HelpButton";

/** Largura e margens do conteúdo de toda tela, abaixo do menu. */
export const pageClass = "mx-auto max-w-screen-2xl px-4 py-6 lg:px-6";

/** Título, uma frase de explicação, ajuda e ação principal sempre no mesmo lugar. */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-80">
        <h1 className="mb-1">{title}</h1>
        {description && <p className="max-w-prose text-base-content/70">{description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <HelpButton />
        {actions}
      </div>
    </header>
  );
}
