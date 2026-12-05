import { schema } from "@sm/db";
import type { AuditEntity } from "@sm/shared";
import { and, eq, inArray } from "drizzle-orm";
import { db, type Tx } from "./db";
import { refuse } from "./refusal";

// Toda escrita da Diretoria passa por orgWrite: transação, Sociedade e Histórico juntos (org-write.test.ts garante).

export interface AuditEntry {
  entity: AuditEntity;
  entityId: string;
  action: "create" | "update" | "delete";
  before?: unknown;
  after?: unknown;
}

/** Quem escreve: a Sociedade e o usuário (c.var das rotas). */
/** Tabelas da Sociedade que o pedido pode apontar por id (conta, pessoa, atividade, verba). */
type OrgTable = typeof schema.accounts | typeof schema.people | typeof schema.activities | typeof schema.councilGrants;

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
      await tx
        .insert(schema.auditLogs)
        .values({ ...e, organizationId: orgId, userId, before: e.before ?? null, after: e.after ?? null });
    },
    /** O id vem do cliente e não pode apontar para outra Sociedade: recusa (invalid_reference) se algum não for desta. Vazios são ignorados. */
    async own(table: OrgTable, ids: (string | null | undefined)[]) {
      const wanted = [...new Set(ids.filter((id): id is string => !!id))];
      if (!wanted.length) return;
      const found = await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.organizationId, orgId), inArray(table.id, wanted)));
      if (found.length !== wanted.length) throw refuse("invalid_reference", 400);
    },
  };
}

export type OrgWrite = ReturnType<typeof scoped>;

/** Trava a Sociedade até o fim da transação: lançamento e fechamento de mês, ou duas inclusões na Diretoria, nunca correm juntos. */
export async function lockOrganization(tx: Tx, orgId: string) {
  await tx
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, orgId))
    .for("update");
}

export function orgWrite<T>(actor: Actor, fn: (w: OrgWrite) => Promise<T>): Promise<T> {
  return db.transaction((tx) => fn(scoped(tx, { orgId: actor.orgId, userId: actor.mandate.userId })));
}
