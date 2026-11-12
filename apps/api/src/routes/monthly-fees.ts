import { schema } from "@sm/db";
import { activeMonths, feeEngagement, feePaymentSchema, type FeeEngagement } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, eq, inArray, isNull, sum } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// Até que mês as mensalidades já venceram: ano passado inteiro, ano atual até o mês corrente.
function cutoffMonth(year: number, now = new Date()) {
  if (year < now.getFullYear()) return 12;
  if (year > now.getFullYear()) return 0;
  return now.getMonth() + 1;
}

async function loadYear(orgId: string, year: number) {
  const [people, memberships, coverages] = await Promise.all([
    db.select({ id: schema.people.id, fullName: schema.people.fullName }).from(schema.people).where(eq(schema.people.organizationId, orgId)),
    db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId)),
    db
      .select()
      .from(schema.feeCoverages)
      .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year))),
  ]);
  return { people, membershipsByPerson: Map.groupBy(memberships, (m) => m.personId), coverages };
}

export const monthlyFeeRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => {
    const { orgId } = c.var;
    const { year } = c.req.valid("query");
    const cutoff = cutoffMonth(year);
    const [{ people, membershipsByPerson, coverages }, [socialYear], [collected]] = await Promise.all([
      loadYear(orgId, year),
      db
        .select({ monthlyFee: schema.socialYears.monthlyFee })
        .from(schema.socialYears)
        .where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year))),
      // Cada lançamento entra uma vez só, mesmo cobrindo vários meses ou pessoas.
      db
        .select({ total: sum(schema.transactions.amount).mapWith(Number) })
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.organizationId, orgId),
            isNull(schema.transactions.deletedAt),
            inArray(
              schema.transactions.id,
              db
                .selectDistinct({ id: schema.feeCoverages.transactionId })
                .from(schema.feeCoverages)
                .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year))),
            ),
          ),
        ),
    ]);
    const coveragesByPerson = Map.groupBy(coverages, (cv) => cv.personId);

    const rows = people
      .map((p) => {
        const active = activeMonths(membershipsByPerson.get(p.id) ?? [], year);
        const paid = Object.fromEntries((coveragesByPerson.get(p.id) ?? []).map((cv) => [cv.month, cv.transactionId]));
        const due = active.filter((m) => m <= cutoff);
        const paidDue = due.filter((m) => paid[m]).length;
        return { personId: p.id, fullName: p.fullName, activeMonths: active, paid, due: due.length, paidDue, engagement: feeEngagement(due.length, paidDue) };
      })
      .filter((r) => r.activeMonths.length > 0 || Object.keys(r.paid).length > 0)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR"));

    const summary: Record<FeeEngagement, number> = { full: 0, regular: 0, partial: 0, none: 0 };
    for (const r of rows) if (r.engagement) summary[r.engagement]++;

    return c.json({ year, cutoffMonth: cutoff, monthlyFee: socialYear?.monthlyFee ?? null, rows, summary, collected: collected?.total ?? 0 });
  })

  .post("/", zValidator("json", feePaymentSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const input = c.req.valid("json");
    const personIds = input.coverages.map((cv) => cv.personId);

    const result = await db.transaction(async (tx) => {
      const [account] = await tx
        .select({ id: schema.accounts.id })
        .from(schema.accounts)
        .where(and(eq(schema.accounts.organizationId, orgId), eq(schema.accounts.id, input.accountId)));
      const people = await tx
        .select({ id: schema.people.id, fullName: schema.people.fullName })
        .from(schema.people)
        .where(and(eq(schema.people.organizationId, orgId), inArray(schema.people.id, personIds)));
      if (!account || people.length !== new Set(personIds).size) return { error: "invalid_reference" as const };

      const memberships = await tx
        .select()
        .from(schema.memberships)
        .where(and(eq(schema.memberships.organizationId, orgId), inArray(schema.memberships.personId, personIds)));
      const byPerson = Map.groupBy(memberships, (m) => m.personId);
      const nameOf = new Map(people.map((p) => [p.id, p.fullName]));

      // Só sócio ativo paga mensalidade; de cooperador o valor deve ser lançado como doação.
      const notActive = input.coverages.flatMap((cv) => {
        const active = activeMonths(byPerson.get(cv.personId) ?? [], input.year);
        return cv.months.filter((m) => !active.includes(m)).map((m) => `${nameOf.get(cv.personId)} (${monthNames[m - 1]})`);
      });
      if (notActive.length) return { error: "fee_not_active" as const, details: notActive };

      const existing = await tx
        .select()
        .from(schema.feeCoverages)
        .where(and(eq(schema.feeCoverages.year, input.year), inArray(schema.feeCoverages.personId, personIds)));
      const taken = input.coverages.flatMap((cv) =>
        cv.months
          .filter((m) => existing.some((e) => e.personId === cv.personId && e.month === m))
          .map((m) => `${nameOf.get(cv.personId)} (${monthNames[m - 1]})`),
      );
      if (taken.length) return { error: "fee_already_paid" as const, details: taken };

      const description =
        input.description ||
        `Mensalidade ${input.coverages
          .map((cv) => `${nameOf.get(cv.personId)} (${cv.months.map((m) => monthNames[m - 1]).join(", ")})`)
          .join("; ")}`;
      const [transaction] = await tx
        .insert(schema.transactions)
        .values({
          organizationId: orgId,
          accountId: input.accountId,
          date: input.date,
          direction: "in",
          category: "monthly_fee",
          amount: input.amount,
          description,
          personId: personIds.length === 1 ? personIds[0] : null,
        })
        .returning();
      const coverages = await tx
        .insert(schema.feeCoverages)
        .values(
          input.coverages.flatMap((cv) =>
            cv.months.map((month) => ({ organizationId: orgId, transactionId: transaction!.id, personId: cv.personId, year: input.year, month })),
          ),
        )
        .returning();
      await audit(tx, {
        organizationId: orgId,
        userId: mandate.userId,
        entity: "transaction",
        entityId: transaction!.id,
        action: "create",
        after: { ...transaction, coverages },
      });
      return { transaction: transaction! };
    });

    if ("error" in result) {
      const status = result.error === "invalid_reference" ? 400 : 409;
      return c.json({ error: result.error, details: "details" in result ? result.details : [] }, status);
    }
    return c.json(result.transaction, 201);
  });
