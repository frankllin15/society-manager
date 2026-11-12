import { schema } from "@sm/db";
import type { Db } from "@sm/db";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface AuditEntry {
  organizationId: string;
  userId: string;
  entity: string;
  entityId: string;
  action: "create" | "update" | "delete";
  before?: unknown;
  after?: unknown;
}

// Sempre chamar dentro da mesma transação da alteração, para nunca haver mudança sem registro.
export async function audit(tx: Tx, entry: AuditEntry) {
  await tx.insert(schema.auditLogs).values({ ...entry, before: entry.before ?? null, after: entry.after ?? null });
}
