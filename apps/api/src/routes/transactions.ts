import { schema } from "@sm/db";
import { isTransfer, splitSchema, transactionCategories, transactionSchema, transferSchema, type TransactionInput } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, gte, inArray, isNull, lt, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { closedMonthAmong } from "../closings";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

const txWhere = (orgId: string, id: string) =>
  and(eq(schema.transactions.organizationId, orgId), eq(schema.transactions.id, id), isNull(schema.transactions.deletedAt));

// Conta, verba, atividade e pessoa precisam ser da mesma sociedade: o id vem do cliente e não pode apontar para outra.
async function referencesBelongToOrg(tx: Tx, orgId: string, input: Partial<TransactionInput>) {
  if (input.accountId) {
    const [account] = await tx
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(and(eq(schema.accounts.organizationId, orgId), eq(schema.accounts.id, input.accountId)));
    if (!account) return false;
  }
  if (input.grantId) {
    const [grant] = await tx
      .select({ id: schema.councilGrants.id })
      .from(schema.councilGrants)
      .where(and(eq(schema.councilGrants.organizationId, orgId), eq(schema.councilGrants.id, input.grantId)));
    if (!grant) return false;
  }
  if (input.activityId) {
    const [activity] = await tx
      .select({ id: schema.activities.id })
      .from(schema.activities)
      .where(and(eq(schema.activities.organizationId, orgId), eq(schema.activities.id, input.activityId)));
    if (!activity) return false;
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

// Lançamento gerado por uma ACI confirmada: os números ficaram gravados na ACI, então só a tela da ACI pode desfazer.
async function isConfirmedAci(tx: Tx, id: string) {
  const [row] = await tx
    .select({ id: schema.aciPayments.id })
    .from(schema.aciPayments)
    .where(and(eq(schema.aciPayments.transactionId, id), eq(schema.aciPayments.status, "confirmed")));
  return !!row;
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
    if (isTransfer(input.category)) return c.json({ error: "use_transfer" }, 400);
    const closed = await closedMonthAmong(db, orgId, [input.date]);
    if (closed) return c.json({ error: "month_closed", month: closed }, 409);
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

  // Transferência: duas pernas (saída da origem, entrada no destino) ligadas pelo mesmo transferId.
  .post("/transfer", zValidator("json", transferSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { date, fromAccountId, toAccountId, amount, description } = c.req.valid("json");
    const closed = await closedMonthAmong(db, orgId, [date]);
    if (closed) return c.json({ error: "month_closed", month: closed }, 409);
    const legs = await db.transaction(async (tx) => {
      const accounts = await tx
        .select({ id: schema.accounts.id, name: schema.accounts.name })
        .from(schema.accounts)
        .where(and(eq(schema.accounts.organizationId, orgId), inArray(schema.accounts.id, [fromAccountId, toAccountId])));
      if (accounts.length !== 2) return null;
      const nameOf = new Map(accounts.map((a) => [a.id, a.name]));
      const transferId = crypto.randomUUID();
      const text = description || `Transferência de ${nameOf.get(fromAccountId)} para ${nameOf.get(toAccountId)}`;
      const legs = await tx
        .insert(schema.transactions)
        .values([
          { organizationId: orgId, transferId, date, amount, description: text, accountId: fromAccountId, category: "transfer_out", direction: "out" },
          { organizationId: orgId, transferId, date, amount, description: text, accountId: toAccountId, category: "transfer_in", direction: "in" },
        ])
        .returning();
      for (const leg of legs) {
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: leg.id, action: "create", after: leg });
      }
      return legs;
    });
    return legs ? c.json(legs, 201) : c.json({ error: "invalid_reference" }, 400);
  })

  // Dividir: o lançamento original vira a 1ª parte e as demais são criadas com os mesmos dados e comprovantes.
  .post("/:id/split", zValidator("param", idParam), zValidator("json", splitSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { parts } = c.req.valid("json");
    const result = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.transactions).where(txWhere(orgId, c.req.valid("param").id));
      if (!before) return { error: "not_found" as const };
      if (before.transferId || before.category === "monthly_fee" || (await isConfirmedAci(tx, before.id))) return { error: "split_not_allowed" as const };
      const closed = await closedMonthAmong(tx, orgId, [before.date]);
      if (closed) return { error: "month_closed" as const, month: closed };
      if (parts.reduce((sum, p) => sum + p.amount, 0) !== before.amount) return { error: "split_total_mismatch" as const };
      for (const p of parts) if (!(await referencesBelongToOrg(tx, orgId, { grantId: p.grantId ?? undefined }))) return { error: "invalid_reference" as const };

      const label = (i: number) => `${before.description} (parte ${i + 1} de ${parts.length})`;
      const [first] = await tx
        .update(schema.transactions)
        .set({ amount: parts[0]!.amount, grantId: parts[0]!.grantId ?? null, description: label(0), updatedAt: new Date() })
        .where(eq(schema.transactions.id, before.id))
        .returning();
      const { id: _id, createdAt: _c, updatedAt: _u, ...copy } = before;
      const others = await tx
        .insert(schema.transactions)
        .values(parts.slice(1).map((p, i) => ({ ...copy, amount: p.amount, grantId: p.grantId ?? null, description: label(i + 1) })))
        .returning();
      const attachments = await tx.select().from(schema.attachments).where(eq(schema.attachments.transactionId, before.id));
      if (attachments.length) {
        await tx.insert(schema.attachments).values(
          others.flatMap((o) => attachments.map(({ id: _a, createdAt: _ca, ...a }) => ({ ...a, transactionId: o.id }))),
        );
      }
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: before.id, action: "update", before, after: { ...first, splitInto: others.map((o) => o.id) } });
      for (const o of others) {
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: o.id, action: "create", after: { ...o, splitFrom: before.id } });
      }
      return { rows: [first!, ...others] };
    });
    if ("error" in result) {
      if (result.error === "month_closed") return c.json({ error: result.error, month: result.month }, 409);
      return c.json({ error: result.error }, result.error === "not_found" ? 404 : 400);
    }
    return c.json(result.rows, 201);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", transactionSchema.partial()), async (c) => {
    const { orgId, mandate } = c.var;
    const input = c.req.valid("json");
    const where = txWhere(orgId, c.req.valid("param").id);
    const result = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.transactions).where(where);
      if (!before) return { error: "not_found" as const };
      // Vale para a data atual e para a nova: não dá para tirar nem colocar lançamento num mês fechado.
      const closed = await closedMonthAmong(tx, orgId, [before.date, input.date]);
      if (closed) return { error: "month_closed" as const, month: closed };
      // No lançamento da ACI só as ligações (verba, atividade) podem mudar; os números ficam com a ACI.
      const onlyLinks = Object.keys(input).every((k) => k === "grantId" || k === "activityId");
      if (!onlyLinks && (await isConfirmedAci(tx, before.id))) return { error: "use_aci" as const };
      if (!(await referencesBelongToOrg(tx, orgId, input))) return { error: "invalid_reference" as const };
      // Trocar de/para mensalidade deixaria meses pagos sem lançamento (ou o contrário).
      if (input.category && input.category !== before.category && (input.category === "monthly_fee" || before.category === "monthly_fee")) {
        return { error: "use_monthly_fees" as const };
      }
      // Transferência só muda de categoria apagando e lançando de novo; o resto vale para as duas pernas.
      if (input.category && input.category !== before.category && (isTransfer(input.category) || before.transferId)) {
        return { error: "use_transfer" as const };
      }
      const [sibling] = before.transferId
        ? await tx
            .select()
            .from(schema.transactions)
            .where(and(eq(schema.transactions.transferId, before.transferId), ne(schema.transactions.id, before.id), isNull(schema.transactions.deletedAt)))
        : [];
      if (sibling && input.accountId && input.accountId === sibling.accountId) return { error: "transfer_same_account" as const };

      const [row] = await tx
        .update(schema.transactions)
        .set({ ...withDirection(input), ...(before.transferId ? { thirdParty: false, personId: null } : {}), updatedAt: new Date() })
        .where(where)
        .returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: row!.id, action: "update", before, after: row });

      const shared = Object.fromEntries(Object.entries({ date: input.date, amount: input.amount, description: input.description }).filter(([, v]) => v !== undefined));
      if (sibling && Object.keys(shared).length) {
        const [other] = await tx
          .update(schema.transactions)
          .set({ ...shared, updatedAt: new Date() })
          .where(eq(schema.transactions.id, sibling.id))
          .returning();
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: sibling.id, action: "update", before: sibling, after: other });
      }
      return { row: row! };
    });
    if ("error" in result) {
      if (result.error === "month_closed") return c.json({ error: result.error, month: result.month }, 409);
      return c.json({ error: result.error }, result.error === "not_found" ? 404 : 400);
    }
    return c.json(result.row);
  })

  // Exclusão lógica: o lançamento some do caixa, mas continua no banco e no histórico.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const where = txWhere(orgId, c.req.valid("param").id);
    const deleted = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.transactions).where(where);
      if (!before) return false;
      const closed = await closedMonthAmong(tx, orgId, [before.date]);
      if (closed) return closed;
      if (await isConfirmedAci(tx, before.id)) return "use_aci" as const;
      // Apagar uma perna da transferência apaga a outra junto, para o saldo não ficar torto.
      if (before.transferId) {
        const legs = await tx
          .update(schema.transactions)
          .set({ deletedAt: new Date() })
          .where(and(eq(schema.transactions.organizationId, orgId), eq(schema.transactions.transferId, before.transferId), isNull(schema.transactions.deletedAt)))
          .returning();
        for (const leg of legs) {
          await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "transaction", entityId: leg.id, action: "delete", after: leg });
        }
        return true;
      }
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
    if (deleted === "use_aci") return c.json({ error: "use_aci" }, 400);
    if (typeof deleted === "string") return c.json({ error: "month_closed", month: deleted }, 409);
    return deleted ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
