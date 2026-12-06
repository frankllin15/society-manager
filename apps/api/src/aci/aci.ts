import { schema } from "@sm/db";
import {
  calculateFederationDues,
  cutoffDate,
  type DuesBasis,
  duesBases,
  formatBRL,
  formatPercent,
  today,
} from "@sm/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { cashBook } from "../cash/cash-book";
import { withEntries } from "../cash/entries";
import { roll } from "../people/roll";
import { db } from "../platform/db";
import type { Actor } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// ACI: a contribuição anual à Federação, calculada sobre os sócios e paga com um Lançamento no Caixa.

/** Sócios ativos na data e, entre eles, os que contribuíram com algum período no ano. */
export async function aciBase(orgId: string, year: number, date: string) {
  const [socialYear] = await db
    .select()
    .from(schema.socialYears)
    .where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year)));
  const [members, coverages, book] = await Promise.all([
    roll(orgId),
    db
      .selectDistinct({ personId: schema.feeCoverages.personId })
      .from(schema.feeCoverages)
      .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year))),
    cashBook(orgId, { year, until: date }),
  ]);
  const paid = new Set(coverages.map((c) => c.personId));
  const active = [...members.activeOn(date)];
  return {
    socialYear: socialYear ?? null,
    activeMembers: active.length,
    contributingMembers: active.filter((id) => paid.has(id)).length,
    balance: book.balance,
  };
}

type AciBase = Awaited<ReturnType<typeof aciBase>>;

/** Os parâmetros do ano e o valor por base de cálculo; sem Parâmetros do ano, não há simulação. */
export function aciSimulations(base: AciBase) {
  const params = base.socialYear && { minimumWage: base.socialYear.minimumWage, rateBps: base.socialYear.duesRateBps };
  const simulations = params
    ? Object.fromEntries(duesBases.map((basis) => [basis, calculateFederationDues({ basis, ...base, ...params })]))
    : null;
  return { params, simulations };
}

/** A tela ACI: a simulação na data e as confirmações do ano. */
export async function aciOverview(orgId: string, year: number, date = cutoffDate(year, today())) {
  const [base, payments] = await Promise.all([
    aciBase(orgId, year, date),
    db
      .select({ payment: schema.aciPayments, closedBy: schema.authUsers.name })
      .from(schema.aciPayments)
      .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.aciPayments.createdBy))
      .where(and(eq(schema.aciPayments.organizationId, orgId), eq(schema.aciPayments.year, year)))
      .orderBy(desc(schema.aciPayments.createdAt)),
  ]);
  const { params, simulations } = aciSimulations(base);
  return {
    year,
    date,
    params,
    activeMembers: base.activeMembers,
    contributingMembers: base.contributingMembers,
    balance: base.balance,
    simulations,
    payments: payments.map((p) => ({ ...p.payment, createdByName: p.closedBy })),
  };
}

export interface AciConfirmInput {
  year: number;
  date: string;
  basis: DuesBasis;
  accountId: string;
  /** Valor pago diferente do calculado (ex.: arredondamento da Federação). Sem ele, vale o calculado. */
  informedTotal?: number;
}

/** Confirmar: grava os números do momento e lança a saída no Caixa, na mesma transação. */
export async function confirmAci(actor: Actor, { year, date, basis, accountId, informedTotal }: AciConfirmInput) {
  const { orgId } = actor;
  if (!date.startsWith(`${year}-`)) throw refuse("aci_date_outside_year", 400);
  const base = await aciBase(orgId, year, date);
  const socialYear = base.socialYear;
  if (!socialYear) throw refuse("aci_no_params", 409);
  const result = calculateFederationDues({
    basis,
    ...base,
    minimumWage: socialYear.minimumWage,
    rateBps: socialYear.duesRateBps,
  });
  if (result.memberCount === 0) throw refuse("aci_no_members", 409);

  return withEntries(actor, async (entries, { tx, userId, audit }) => {
    const [existing] = await tx
      .select({ id: schema.aciPayments.id })
      .from(schema.aciPayments)
      .where(
        and(
          eq(schema.aciPayments.organizationId, orgId),
          eq(schema.aciPayments.year, year),
          eq(schema.aciPayments.status, "confirmed"),
        ),
      );
    if (existing) throw refuse("aci_already_confirmed", 409);

    const calculated = `${result.memberCount} sócios × ${formatBRL(result.perMember)} (${formatPercent(socialYear.duesRateBps)}% do salário mínimo)`;
    // Valor informado fica no total; o cálculo continua guardado (memberCount × perMember) para comparação.
    const total = informedTotal ?? result.total;
    const description =
      total === result.total
        ? `ACI ${year}: ${calculated}`
        : `ACI ${year}: valor informado ${formatBRL(total)} (calculado: ${calculated} = ${formatBRL(result.total)})`;
    const entry = await entries.create(
      { accountId, date, category: "federation_dues", amount: total, description },
      "aci",
    );
    const [payment] = await tx
      .insert(schema.aciPayments)
      .values({
        organizationId: orgId,
        year,
        basis,
        referenceDate: date,
        memberCount: result.memberCount,
        minimumWage: socialYear.minimumWage,
        rateBps: socialYear.duesRateBps,
        perMember: result.perMember,
        total,
        entryId: entry.id,
        createdBy: userId,
      })
      .returning();
    await audit({ entity: "aci_payment", entityId: payment!.id, action: "create", after: { ...payment, entry } });
    return payment!;
  });
}

/** Desfazer: para uma confirmação feita por engano. O lançamento sai do Caixa e a ACI pode ser confirmada de novo. */
export async function undoAci(actor: Actor, id: string) {
  return withEntries(actor, async (entries, { tx, orgId, userId, audit }) => {
    const [payment] = await tx
      .select()
      .from(schema.aciPayments)
      .where(
        and(
          eq(schema.aciPayments.organizationId, orgId),
          eq(schema.aciPayments.id, id),
          eq(schema.aciPayments.status, "confirmed"),
        ),
      );
    if (!payment) throw refuse("not_found", 404);
    const entry = await entries.remove(payment.entryId, "aci");
    // Se o lançamento foi dividido no Caixa (parte verba, parte caixa), as outras partes saem junto.
    const parts = await tx
      .select({ id: schema.entries.id })
      .from(schema.entries)
      .where(
        and(
          eq(schema.entries.organizationId, orgId),
          eq(schema.entries.splitFrom, payment.entryId),
          isNull(schema.entries.deletedAt),
        ),
      );
    for (const p of parts) await entries.remove(p.id, "aci");
    const [undone] = await tx
      .update(schema.aciPayments)
      .set({ status: "undone", undoneBy: userId, undoneAt: new Date() })
      .where(eq(schema.aciPayments.id, payment.id))
      .returning();
    await audit({
      entity: "aci_payment",
      entityId: payment.id,
      action: "update",
      before: payment,
      after: { ...undone, entry },
    });
    return undone!;
  });
}
