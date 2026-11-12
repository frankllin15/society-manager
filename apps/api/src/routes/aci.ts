import { schema } from "@sm/db";
import { calculateFederationDues, duesBases, formatBRL, formatPercent, membershipOn, today } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { closedMonthAmong } from "../closings";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

const isoDate = z.iso.date();
const simulateQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100), date: isoDate.optional() });
const confirmSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  date: isoDate,
  basis: z.enum(duesBases),
  accountId: z.uuid(),
  /** Valor pago diferente do calculado (ex.: arredondamento da Federação). Sem ele, vale o calculado. */
  informedTotal: z.number().int().positive().optional(),
});
const idParam = z.object({ id: z.uuid() });

// Data de referência padrão: hoje no ano atual; 31/12 nos anos anteriores.
export const defaultDate = (year: number) => (year === new Date().getFullYear() ? today() : `${year}-12-31`);

/** Sócios ativos na data e, entre eles, os que contribuíram com algum período no ano. */
export async function aciBase(orgId: string, year: number, date: string) {
  const [socialYear] = await db
    .select()
    .from(schema.socialYears)
    .where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year)));
  const [memberships, coverages, [balance]] = await Promise.all([
    db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId)),
    db
      .selectDistinct({ personId: schema.feeCoverages.personId })
      .from(schema.feeCoverages)
      .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year))),
    db
      .select({ movement: sql<string>`coalesce(sum(case when ${schema.transactions.direction} = 'in' then ${schema.transactions.amount} else -${schema.transactions.amount} end), 0)` })
      .from(schema.transactions)
      .where(
        and(
          eq(schema.transactions.organizationId, orgId),
          isNull(schema.transactions.deletedAt),
          gte(schema.transactions.date, `${year}-01-01`),
          lte(schema.transactions.date, date),
        ),
      ),
  ]);
  const paid = new Set(coverages.map((c) => c.personId));
  const active = [...Map.groupBy(memberships, (m) => m.personId)].filter(([, history]) => membershipOn(history, date)?.type === "active").map(([id]) => id);
  return {
    socialYear: socialYear ?? null,
    activeMembers: active.length,
    contributingMembers: active.filter((id) => paid.has(id)).length,
    balance: (socialYear?.openingBalance ?? 0) + Number(balance?.movement ?? 0),
  };
}

export const aciRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", simulateQuery), async (c) => {
    const { orgId } = c.var;
    const { year } = c.req.valid("query");
    const date = c.req.valid("query").date ?? defaultDate(year);
    const [base, payments] = await Promise.all([
      aciBase(orgId, year, date),
      db
        .select({ payment: schema.aciPayments, closedBy: schema.authUsers.email })
        .from(schema.aciPayments)
        .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.aciPayments.createdBy))
        .where(and(eq(schema.aciPayments.organizationId, orgId), eq(schema.aciPayments.year, year)))
        .orderBy(desc(schema.aciPayments.createdAt)),
    ]);
    const params = base.socialYear && { minimumWage: base.socialYear.minimumWage, rateBps: base.socialYear.duesRateBps };
    const simulations = params
      ? Object.fromEntries(duesBases.map((basis) => [basis, calculateFederationDues({ basis, ...base, ...params })]))
      : null;
    return c.json({
      year,
      date,
      params,
      activeMembers: base.activeMembers,
      contributingMembers: base.contributingMembers,
      balance: base.balance,
      simulations,
      payments: payments.map((p) => ({ ...p.payment, createdByEmail: p.closedBy })),
    });
  })

  // Confirmar: grava os números do momento e lança a saída no Caixa, na mesma transação.
  .post("/confirm", zValidator("json", confirmSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { year, date, basis, accountId, informedTotal } = c.req.valid("json");
    if (!date.startsWith(`${year}-`)) return c.json({ error: "aci_date_outside_year" }, 400);
    const closed = await closedMonthAmong(db, orgId, [date]);
    if (closed) return c.json({ error: "month_closed", month: closed }, 409);

    const base = await aciBase(orgId, year, date);
    if (!base.socialYear) return c.json({ error: "aci_no_params" }, 409);
    const result = calculateFederationDues({ basis, ...base, minimumWage: base.socialYear.minimumWage, rateBps: base.socialYear.duesRateBps });
    if (result.memberCount === 0) return c.json({ error: "aci_no_members" }, 409);

    const created = await db.transaction(async (tx) => {
      const [account] = await tx
        .select({ id: schema.accounts.id })
        .from(schema.accounts)
        .where(and(eq(schema.accounts.organizationId, orgId), eq(schema.accounts.id, accountId)));
      if (!account) return { error: "invalid_reference" as const };
      const [existing] = await tx
        .select({ id: schema.aciPayments.id })
        .from(schema.aciPayments)
        .where(and(eq(schema.aciPayments.organizationId, orgId), eq(schema.aciPayments.year, year), eq(schema.aciPayments.status, "confirmed")));
      if (existing) return { error: "aci_already_confirmed" as const };

      const calculated = `${result.memberCount} sócios × ${formatBRL(result.perMember)} (${formatPercent(base.socialYear!.duesRateBps)}% do salário mínimo)`;
      // Valor informado fica no total; o cálculo continua guardado (memberCount × perMember) para comparação.
      const total = informedTotal ?? result.total;
      const description =
        total === result.total
          ? `ACI ${year}: ${calculated}`
          : `ACI ${year}: valor informado ${formatBRL(total)} (calculado: ${calculated} = ${formatBRL(result.total)})`;
      const [transaction] = await tx
        .insert(schema.transactions)
        .values({ organizationId: orgId, accountId, date, direction: "out", category: "federation_dues", amount: total, description })
        .returning();
      const [payment] = await tx
        .insert(schema.aciPayments)
        .values({
          organizationId: orgId,
          year,
          basis,
          referenceDate: date,
          memberCount: result.memberCount,
          minimumWage: base.socialYear!.minimumWage,
          rateBps: base.socialYear!.duesRateBps,
          perMember: result.perMember,
          total,
          transactionId: transaction!.id,
          createdBy: mandate.userId,
        })
        .returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "aci_payment", entityId: payment!.id, action: "create", after: { ...payment, transaction } });
      return { payment: payment! };
    });
    if ("error" in created) return c.json({ error: created.error }, created.error === "invalid_reference" ? 400 : 409);
    return c.json(created.payment, 201);
  })

  // Desfazer: para uma confirmação feita por engano. O lançamento sai do Caixa e a ACI pode ser confirmada de novo.
  .post("/:id/undo", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const result = await db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(schema.aciPayments)
        .where(and(eq(schema.aciPayments.organizationId, orgId), eq(schema.aciPayments.id, c.req.valid("param").id), eq(schema.aciPayments.status, "confirmed")));
      if (!payment) return { error: "not_found" as const };
      const closed = await closedMonthAmong(tx, orgId, [payment.referenceDate]);
      if (closed) return { error: "month_closed" as const, month: closed };
      const [transaction] = await tx
        .update(schema.transactions)
        .set({ deletedAt: new Date() })
        .where(eq(schema.transactions.id, payment.transactionId))
        .returning();
      const [undone] = await tx
        .update(schema.aciPayments)
        .set({ status: "undone", undoneBy: mandate.userId, undoneAt: new Date() })
        .where(eq(schema.aciPayments.id, payment.id))
        .returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "aci_payment", entityId: payment.id, action: "update", before: payment, after: { ...undone, transaction } });
      return { payment: undone! };
    });
    if ("error" in result) {
      if (result.error === "month_closed") return c.json({ error: result.error, month: result.month }, 409);
      return c.json({ error: result.error }, 404);
    }
    return c.json(result.payment);
  });
