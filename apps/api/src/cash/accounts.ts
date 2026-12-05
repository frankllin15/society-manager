import { schema } from "@sm/db";
import type { AccountInput } from "@sm/shared";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// As Contas da Sociedade (banco, caixa em espécie...), onde os Lançamentos acontecem.

export const listAccounts = (orgId: string) =>
  db.select().from(schema.accounts).where(eq(schema.accounts.organizationId, orgId)).orderBy(asc(schema.accounts.name));

export async function createAccount(actor: Actor, input: AccountInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [row] = await tx
      .insert(schema.accounts)
      .values({ ...input, organizationId: orgId })
      .returning();
    await audit({ entity: "account", entityId: row!.id, action: "create", after: row });
    return row!;
  });
}

export async function updateAccount(actor: Actor, id: string, input: Partial<AccountInput>) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = and(eq(schema.accounts.organizationId, orgId), eq(schema.accounts.id, id));
    const [before] = await tx.select().from(schema.accounts).where(where);
    if (!before) throw refuse("not_found", 404);
    const [row] = await tx
      .update(schema.accounts)
      .set({ ...input, updatedAt: new Date() })
      .where(where)
      .returning();
    await audit({ entity: "account", entityId: row!.id, action: "update", before, after: row });
    return row!;
  });
}
