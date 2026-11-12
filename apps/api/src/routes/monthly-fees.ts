import { schema } from "@sm/db";
import {
  activeMonths,
  calculateFederationDues,
  duePeriods,
  feeEngagement,
  feePaymentSchema,
  payablePeriods,
  periodLabel,
  type FeeEngagement,
  type FeeModel,
} from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { closedMonthAmong } from "../closings";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

// Até que mês as mensalidades já venceram: ano passado inteiro, ano atual até o mês corrente.
function cutoffMonth(year: number, now = new Date()) {
  if (year < now.getFullYear()) return 12;
  if (year > now.getFullYear()) return 0;
  return now.getMonth() + 1;
}

// Sem parâmetros cadastrados para o ano, vale o modelo de mensalidade (o padrão).
async function yearParams(orgId: string, year: number) {
  const [row] = await db.select().from(schema.socialYears).where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year)));
  const model: FeeModel = row?.feeModel ?? "monthly";
  // Anuidade: o sócio paga o mesmo valor por cabeça da ACI (Anuidade por Contribuição Individual) paga à Federação.
  const annualFee = row ? calculateFederationDues({ basis: "allActive", activeMembers: 1, contributingMembers: 1, minimumWage: row.minimumWage, rateBps: row.duesRateBps }).perMember : null;
  return { row, model, annualFee };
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

/** Grade de contribuições do ano e resumo de adimplência; usada pela tela e pelo relatório anual. */
export async function feeOverview(orgId: string, year: number, cutoff = cutoffMonth(year)) {
  const [{ people, membershipsByPerson, coverages }, params, shares] = await Promise.all([
    loadYear(orgId, year),
    yearParams(orgId, year),
    // Cada lançamento entra uma vez só; se cobre dois anos, cada ano fica com a parte dos períodos dele.
    db
      .select({
        amount: schema.transactions.amount,
        inYear: sql<number>`count(*) filter (where ${schema.feeCoverages.year} = ${year})`.mapWith(Number),
        total: count(),
      })
      .from(schema.transactions)
      .innerJoin(schema.feeCoverages, eq(schema.feeCoverages.transactionId, schema.transactions.id))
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
      )
      .groupBy(schema.transactions.id),
  ]);
  // shortcut: arredonda por lançamento, então as partes de um pagamento em dois anos podem diferir 1 centavo do total.
  const collected = shares.reduce((acc, t) => acc + Math.round((t.amount * t.inYear) / t.total), 0);
  const coveragesByPerson = Map.groupBy(coverages, (cv) => cv.personId);

  const rows = people
    .map((p) => {
      const active = activeMonths(membershipsByPerson.get(p.id) ?? [], year);
      const paid = Object.fromEntries((coveragesByPerson.get(p.id) ?? []).map((cv) => [cv.month, cv.transactionId]));
      const payable = payablePeriods(params.model, active);
      const due = duePeriods(params.model, active, cutoff);
      const paidDue = due.filter((m) => paid[m]).length;
      return { personId: p.id, fullName: p.fullName, activeMonths: active, payable, paid, due: due.length, paidDue, engagement: feeEngagement(due.length, paidDue) };
    })
    .filter((r) => r.payable.length > 0 || Object.keys(r.paid).length > 0)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR"));

  const summary: Record<FeeEngagement, number> = { full: 0, regular: 0, partial: 0, none: 0 };
  for (const r of rows) if (r.engagement) summary[r.engagement]++;

  return {
    year,
    cutoffMonth: cutoff,
    feeModel: params.model,
    monthlyFee: params.row?.monthlyFee ?? null,
    annualFee: params.annualFee,
    rows,
    summary,
    collected,
  };
}

export const monthlyFeeRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => {
    const { orgId } = c.var;
    const { year } = c.req.valid("query");
    return c.json(await feeOverview(orgId, year));
  })

  // Detalhe de um pagamento (clique no ✓ da grade), para conferir ou desfazer.
  .get("/payments/:id", zValidator("param", z.object({ id: z.uuid() })), async (c) => {
    const { orgId } = c.var;
    const { id } = c.req.valid("param");
    const [payment] = await db
      .select({
        id: schema.transactions.id,
        date: schema.transactions.date,
        amount: schema.transactions.amount,
        description: schema.transactions.description,
        accountName: schema.accounts.name,
      })
      .from(schema.transactions)
      .innerJoin(schema.accounts, eq(schema.accounts.id, schema.transactions.accountId))
      .where(
        and(
          eq(schema.transactions.organizationId, orgId),
          eq(schema.transactions.id, id),
          eq(schema.transactions.category, "monthly_fee"),
          isNull(schema.transactions.deletedAt),
        ),
      );
    if (!payment) return c.json({ error: "not_found" }, 404);
    const coverages = await db
      .select({ fullName: schema.people.fullName, year: schema.feeCoverages.year, month: schema.feeCoverages.month })
      .from(schema.feeCoverages)
      .innerJoin(schema.people, eq(schema.people.id, schema.feeCoverages.personId))
      .where(eq(schema.feeCoverages.transactionId, id))
      .orderBy(schema.people.fullName, schema.feeCoverages.year, schema.feeCoverages.month);
    return c.json({ ...payment, coverages });
  })

  .post("/", zValidator("json", feePaymentSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const input = c.req.valid("json");
    // Cada período leva o próprio ano: um mesmo PIX pode cobrir dezembro de um ano e janeiro do seguinte.
    const items = input.coverages.map((cv) => ({ ...cv, year: cv.year ?? input.year })).sort((a, b) => a.year - b.year);
    const personIds = items.map((cv) => cv.personId);
    const years = [...new Set(items.map((cv) => cv.year))].sort();
    const closed = await closedMonthAmong(db, orgId, [input.date]);
    if (closed) return c.json({ error: "month_closed", details: [closed] }, 409);
    const models = new Map(await Promise.all(years.map(async (y) => [y, (await yearParams(orgId, y)).model] as const)));
    const disabled = years.filter((y) => models.get(y) === "none");
    if (disabled.length) return c.json({ error: "fees_disabled", details: disabled.map(String) }, 409);
    const multiYear = years.length > 1;
    const label = (m: number, y: number) => (multiYear ? `${periodLabel(m)}/${y}` : periodLabel(m));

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

      // Só sócio ativo contribui, e só nos períodos do modelo do ano; de cooperador o valor deve ser lançado como doação.
      const notActive = items.flatMap((cv) => {
        const payable = payablePeriods(models.get(cv.year)!, activeMonths(byPerson.get(cv.personId) ?? [], cv.year));
        return cv.months.filter((m) => !payable.includes(m)).map((m) => `${nameOf.get(cv.personId)} (${label(m, cv.year)})`);
      });
      if (notActive.length) return { error: "fee_not_active" as const, details: notActive };

      const existing = await tx
        .select()
        .from(schema.feeCoverages)
        .where(and(inArray(schema.feeCoverages.year, years), inArray(schema.feeCoverages.personId, personIds)));
      const taken = items.flatMap((cv) =>
        cv.months
          .filter((m) => existing.some((e) => e.personId === cv.personId && e.year === cv.year && e.month === m))
          .map((m) => `${nameOf.get(cv.personId)} (${label(m, cv.year)})`),
      );
      if (taken.length) return { error: "fee_already_paid" as const, details: taken };

      // Mesma pessoa em dois anos aparece uma vez só: "Fulano (dez/2025, jan/2026)".
      const periodsByPerson = Map.groupBy(
        items.flatMap((cv) => cv.months.map((m) => ({ personId: cv.personId, text: label(m, cv.year) }))),
        (x) => x.personId,
      );
      const description =
        input.description ||
        (!multiYear && models.get(years[0]!) === "annual"
          ? `Anuidade ${years[0]} ${[...periodsByPerson.keys()].map((id) => nameOf.get(id)).join("; ")}`
          : `Mensalidade ${[...periodsByPerson]
              .map(([id, ps]) => `${nameOf.get(id)} (${ps.map((x) => x.text).join(", ")})`)
              .join("; ")}`);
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
          personId: new Set(personIds).size === 1 ? personIds[0] : null,
        })
        .returning();
      const coverages = await tx
        .insert(schema.feeCoverages)
        .values(
          items.flatMap((cv) =>
            cv.months.map((month) => ({ organizationId: orgId, transactionId: transaction!.id, personId: cv.personId, year: cv.year, month })),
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
