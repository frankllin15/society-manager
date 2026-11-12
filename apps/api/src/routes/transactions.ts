import { schema } from "@sm/db";
import { transactionCategories, transactionSchema, type TransactionInput } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

const txWhere = (orgId: string, id: string) =>
  and(eq(schema.transactions.organizationId, orgId), eq(schema.transactions.id, id), isNull(schema.transactions.deletedAt));

// Conta e pessoa precisam ser da mesma sociedade: o id vem do cliente e não pode apontar para outra.
async function referencesBelongToOrg(tx: Tx, orgId: string, input: Partial<TransactionInput>) {
  if (input.accountId) {
    const [account] = await tx
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(and(eq(schema.accounts.organizationId, orgId), eq(schema.accounts.id, input.accountId)));
    if (!account) return false;
  }
  if (input.personId) {
    const [person] = await tx
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(and(eq(schema.people.organizationId, orgId), eq(schema.people.id, input.personId)));
    if (!person) return false;
  }
  return true;
}

const withDirection = <T extends Partial<TransactionInput>>(input: T) =>
  input.category ? { ...input, direction: transactionCategories[input.category].direction } : input;

export const transactionRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => {
    const { orgId } = c.var;
    const { year } = c.req.valid("query");
    const [rows, [socialYear]] = await Promise.all([
      db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.organizationId, orgId),
            isNull(schema.transactions.deletedAt),
            gte(schema.transactions.date, `${year}-01-01`),
            lt(schema.transactions.date, `${year + 1}-01-01`),
          ),
        )
        .orderBy(asc(schema.transactions.date), asc(schema.transactions.createdAt)),
      db
        .select({ openingBalance: schema.socialYears.openingBalance })
        .from(schema.socialYears)
        .where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year))),
    ]);
    const attachments = rows.length
      ? await db
          .select({
            id: schema.attachments.id,
            transactionId: schema.attachments.transactionId,
            fileName: schema.attachments.fileName,
            provider: schema.attachments.provider,
          })
          .from(schema.attachments)
          .where(and(eq(schema.attachments.organizationId, orgId), inArray(schema.attachments.transactionId, rows.map((r) => r.id))))
      : [];
    const byTransaction = Map.groupBy(attachments, (a) => a.transactionId);
    return c.json({
      year,
      openingBalance: socialYear?.openingBalance ?? null,
      rows: rows.map((r) => ({ ...r, attachments: byTransaction.get(r.id) ?? [] })),
    });
  })

  .post("/", zValidator("json", transactionSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const input = c.req.valid("json");
    // Mensalidade precisa dos meses e pessoas cobertos: é lançada pela rota de mensalidades.
    if (input.category === "monthly_fee") return c.json({ error: "use_monthly_fees" }, 400);
    const row = await db.transaction(async (tx) => {
      if (!(await referencesBelongToOrg(tx, orgId, input))) return null;
      const [row] = await tx
        .insert(schema.transactions)
        .values({ ...input, direction: transactionCategories[input.category].direction, organizationId: orgId })
        .returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: row!.id, action: "create", after: row });
      return row!;
    });
    return row ? c.json(row, 201) : c.json({ error: "invalid_reference" }, 400);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", transactionSchema.partial()), async (c) => {
    const { orgId, mandate } = c.var;
    const input = c.req.valid("json");
    const where = txWhere(orgId, c.req.valid("param").id);
    const result = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.transactions).where(where);
      if (!before) return { error: "not_found" as const };
      if (!(await referencesBelongToOrg(tx, orgId, input))) return { error: "invalid_reference" as const };
      // Trocar de/para mensalidade deixaria meses pagos sem lançamento (ou o contrário).
      if (input.category && input.category !== before.category && (input.category === "monthly_fee" || before.category === "monthly_fee")) {
        return { error: "use_monthly_fees" as const };
      }
      const [row] = await tx
        .update(schema.transactions)
        .set({ ...withDirection(input), updatedAt: new Date() })
        .where(where)
        .returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: row!.id, action: "update", before, after: row });
      return { row: row! };
    });
    if ("error" in result) return c.json({ error: result.error }, result.error === "not_found" ? 404 : 400);
    return c.json(result.row);
  })

  // Exclusão lógica: o lançamento some do caixa, mas continua no banco e no histórico.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const where = txWhere(orgId, c.req.valid("param").id);
    const deleted = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.transactions).where(where);
      if (!before) return false;
      const [row] = await tx.update(schema.transactions).set({ deletedAt: new Date() }).where(where).returning();
      // Excluir um pagamento de mensalidade libera os meses que ele cobria; o histórico guarda quais eram.
      const coverages = await tx.delete(schema.feeCoverages).where(eq(schema.feeCoverages.transactionId, before.id)).returning();
      await audit(tx, {
        organizationId: orgId,
        userId: mandate.userId,
        entity: "transaction",
        entityId: before.id,
        action: "delete",
        before: coverages.length ? { ...before, coverages } : before,
        after: row,
      });
      return true;
    });
    return deleted ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
