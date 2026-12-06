import { schema } from "@sm/db";
import type { AccountInput } from "@sm/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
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

export async function updateAccount(
  actor: Actor,
  id: string,
  { archived, ...input }: Partial<AccountInput> & { archived?: boolean },
) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = and(eq(schema.accounts.organizationId, orgId), eq(schema.accounts.id, id));
    const [before] = await tx.select().from(schema.accounts).where(where);
    if (!before) throw refuse("not_found", 404);
    if (archived) {
      // Só desativa conta zerada: o dinheiro que ainda está nela sumiria das listas.
      const [{ balance }] = (await tx
        .select({
          balance:
            sql<number>`coalesce(sum(case when ${schema.entries.direction} = 'in' then ${schema.entries.amount} else -${schema.entries.amount} end), 0)`.mapWith(
              Number,
            ),
        })
        .from(schema.entries)
        .where(and(eq(schema.entries.accountId, id), isNull(schema.entries.deletedAt)))) as [{ balance: number }];
      if (balance !== 0) throw refuse("account_has_balance", 409);
    }
    const archivedAt = archived === undefined ? {} : { archivedAt: archived ? new Date() : null };
    const [row] = await tx
      .update(schema.accounts)
      .set({ ...input, ...archivedAt, updatedAt: new Date() })
      .where(where)
      .returning();
    await audit({ entity: "account", entityId: row!.id, action: "update", before, after: row });
    return row!;
  });
}
