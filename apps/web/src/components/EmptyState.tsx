import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** O que falta e um botão para resolver, em vez de um parágrafo solto. */
export function EmptyState({
  icon: Icon,
  children,
  action,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card card-border bg-base-100">
      <div className="card-body items-center gap-3 text-center">
        {Icon && <Icon aria-hidden className="size-8 text-base-content/50" />}
        <div className="max-w-prose">{children}</div>
        {action}
      </div>
    </div>
  );
}
