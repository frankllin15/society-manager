import { schema } from "@sm/db";
import type { AuditEntity } from "@sm/shared";
import { and, eq, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db, type Tx } from "./db";

// Toda escrita da Diretoria passa por orgWrite: transação, Sociedade e Histórico juntos (org-write.test.ts garante).

export interface AuditEntry {
  entity: AuditEntity;
  entityId: string;
  action: "create" | "update" | "delete";
  before?: unknown;
  after?: unknown;
}

/** Quem escreve: a Sociedade e o usuário (c.var das rotas). */
export interface Actor {
  orgId: string;
  mandate: { userId: string };
}

/** Contexto de escrita sobre uma transação já aberta. Direto só no org-setup, que cria a Sociedade dentro dela. */
export function scoped(tx: Tx, { orgId, userId }: { orgId: string; userId: string }) {
  return {
    tx,
    orgId,
    userId,
    /** Registra no Histórico, na mesma transação da alteração: nunca há mudança sem registro. */
    async audit(e: AuditEntry) {
      await tx.insert(schema.auditLogs).values({ ...e, organizationId: orgId, userId, before: e.before ?? null, after: e.after ?? null });
    },
    /** Filtro da Sociedade mais as condições dadas. */
    inOrg: (T: { organizationId: PgColumn }, ...conds: (SQL | undefined)[]) => and(eq(T.organizationId, orgId), ...conds),
  };
}

export type OrgWrite = ReturnType<typeof scoped>;

/** Trava a Sociedade até o fim da transação: lançamento e fechamento de mês, ou duas inclusões na Diretoria, nunca correm juntos. */
export async function lockOrganization(tx: Tx, orgId: string) {
  await tx.select({ id: schema.organizations.id }).from(schema.organizations).where(eq(schema.organizations.id, orgId)).for("update");
}

export function orgWrite<T>(actor: Actor, fn: (w: OrgWrite) => Promise<T>): Promise<T> {
  return db.transaction((tx) => fn(scoped(tx, { orgId: actor.orgId, userId: actor.mandate.userId })));
}
