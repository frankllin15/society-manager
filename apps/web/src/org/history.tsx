import {
  auditActionLabels,
  auditChanges,
  auditEntityLabels,
  auditFieldLabels,
  auditSubject,
  describeAuditValue,
} from "@sm/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { History as HistoryIcon } from "lucide-react";
import { useState } from "react";
import { api, ok } from "../app/api";
import { EmptyState } from "../components/EmptyState";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

export function HistoryPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/historico" });
  const [entity, setEntity] = useState("");

  const history = useInfiniteQuery({
    queryKey: ["orgs", orgId, "history", entity],
    initialPageParam: "",
    getNextPageParam: (last: { nextBefore: string | null }) => last.nextBefore ?? undefined,
    queryFn: async ({ pageParam }) => {
      const query = { limit: "50", ...(entity ? { entity } : {}), ...(pageParam ? { before: pageParam } : {}) };
      return ok(api.orgs[":orgId"].history.$get({ param: { orgId }, query }));
    },
  });

  const rows = history.data?.pages.flatMap((p) => p.rows) ?? [];
  const names = Object.assign({}, ...(history.data?.pages.map((p) => p.names) ?? [])) as Record<string, string>;

  return (
    <main>
      <PageHeader
        title="Histórico de alterações"
        description="Tudo o que foi criado, alterado ou excluído, por quem e quando. Nada some daqui."
      />

      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="history-entity" className="m-0">
            Mostrar
          </label>
          <select id="history-entity" className="w-auto" value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option value="">Tudo</option>
            {Object.entries(auditEntityLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        {history.isPending && <Loading />}
        {history.isError && (
          <p role="alert" className="alert alert-error alert-soft">
            {history.error.message}
          </p>
        )}
        {history.data && rows.length === 0 && (
          <EmptyState icon={HistoryIcon}>
            <p>Nenhuma alteração registrada.</p>
          </EmptyState>
        )}

        {rows.length > 0 && (
          <ol className="list rounded-box border border-base-300 bg-base-100">
            {rows.map((r) => {
              const subject = auditSubject(r.before, r.after);
              // Alteração: tudo o que mudou. Criação e exclusão: os principais campos do registro criado ou excluído.
              const shown =
                r.action === "update"
                  ? auditChanges(r.before, r.after)
                  : auditChanges(r.action === "delete" ? r.before : null, r.action === "delete" ? null : r.after)
                      .filter((c) => auditFieldLabels[c.field] && c.field !== "deletedAt")
                      .slice(0, 6);
              return (
                <li key={r.id} className="list-row block text-sm">
                  <p>
                    <span className="text-base-content/70">{new Date(r.createdAt).toLocaleString("pt-BR")}</span> ·{" "}
                    <strong>{r.userEmail}</strong> {auditActionLabels[r.action] ?? r.action}{" "}
                    <span className="font-semibold">{auditEntityLabels[r.entity] ?? r.entity}</span>
                    {subject && <> “{subject}”</>}
                  </p>
                  {shown.length > 0 && (
                    <ul className="mt-1 grid gap-0.5 text-base-content/70">
                      {shown.map((c) => (
                        <li key={c.field}>
                          {auditFieldLabels[c.field] ?? c.field}:{" "}
                          {r.action === "update" ? (
                            <>
                              <span className="line-through decoration-base-content/50">
                                {describeAuditValue(c.field, c.before, names)}
                              </span>{" "}
                              → <span>{describeAuditValue(c.field, c.after, names)}</span>
                            </>
                          ) : (
                            describeAuditValue(c.field, r.action === "delete" ? c.before : c.after, names)
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {history.hasNextPage && (
          <div>
            <button type="button" disabled={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>
              {history.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
