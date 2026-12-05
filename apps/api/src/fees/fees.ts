import { schema } from "@sm/db";
import {
  type FeeEngagement,
  type FeeModel,
  type FeePaymentInput,
  feeYear,
  lastDueMonth,
  payablePeriods,
  periodLabel,
  perMemberDues,
  today,
} from "@sm/shared";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { withEntries } from "../cash/entries";
import { roll } from "../people/roll";
import { db } from "../platform/db";
import type { Actor } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// Contribuições (ver o GLOSSARY.md): a grade do ano e o registro de pagamento. Desfazer é excluir o lançamento (entries.remove).

// Sem parâmetros cadastrados para o ano, vale o modelo de mensalidade (o padrão).
async function yearParams(orgId: string, year: number) {
  const [row] = await db
    .select()
    .from(schema.socialYears)
    .where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year)));
  const model: FeeModel = row?.feeModel ?? "monthly";
  // Anuidade: o sócio paga o mesmo valor por cabeça da ACI (Anuidade por Contribuição Individual) paga à Federação.
  const annualFee = row ? perMemberDues(row.minimumWage, row.duesRateBps) : null;
  // Valor de um Período no modelo do ano; null quando não foi cadastrado.
  const fee = model === "annual" ? annualFee : model === "monthly" ? (row?.monthlyFee ?? null) : null;
  return { row, model, fee };
}

async function loadYear(orgId: string, year: number) {
  const [people, members, coverages] = await Promise.all([
    db
      .select({ id: schema.people.id, fullName: schema.people.fullName })
      .from(schema.people)
      .where(eq(schema.people.organizationId, orgId)),
    roll(orgId),
    db
      .select()
      .from(schema.feeCoverages)
      .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year))),
  ]);
  return { people, members, coverages };
}

/** Grade de contribuições do ano e resumo de adimplência; usada pela tela e pelo relatório anual. */
export async function feeOverview(orgId: string, year: number, cutoff = lastDueMonth(year, today())) {
  const [{ people, members, coverages }, params, shares] = await Promise.all([
    loadYear(orgId, year),
    yearParams(orgId, year),
    // Cada lançamento entra uma vez só; se cobre dois anos, cada ano fica com a parte dos períodos dele.
    db
      .select({
        amount: schema.entries.amount,
        inYear: sql<number>`count(*) filter (where ${schema.feeCoverages.year} = ${year})`.mapWith(Number),
        total: count(),
      })
      .from(schema.entries)
      .innerJoin(schema.feeCoverages, eq(schema.feeCoverages.entryId, schema.entries.id))
      .where(
        and(
          eq(schema.entries.organizationId, orgId),
          isNull(schema.entries.deletedAt),
          inArray(
            schema.entries.id,
            db
              .selectDistinct({ id: schema.feeCoverages.entryId })
              .from(schema.feeCoverages)
              .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year))),
          ),
        ),
      )
      .groupBy(schema.entries.id),
  ]);
  // shortcut: arredonda por lançamento, então as partes de um pagamento em dois anos podem diferir 1 centavo do total.
  const collected = shares.reduce((acc, t) => acc + Math.round((t.amount * t.inYear) / t.total), 0);
  const coveragesByPerson = Map.groupBy(coverages, (cv) => cv.personId);

  const rows = people
    .map((p) => {
      const active = members.activeMonths(p.id, year);
      const paid: Record<number, string> = Object.fromEntries(
        (coveragesByPerson.get(p.id) ?? []).map((cv) => [cv.month, cv.entryId]),
      );
      return {
        personId: p.id,
        fullName: p.fullName,
        activeMonths: active,
        paid,
        ...feeYear({ model: params.model, activeMonths: active, paid, cutoffMonth: cutoff }),
      };
    })
    // Na grade, quem deve algum Período no ano ou tem pagamento nele.
    .filter((r) => r.periods.some((p) => p.state !== "not_member") || Object.keys(r.paid).length > 0)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR"));

  const summary: Record<FeeEngagement, number> = { full: 0, regular: 0, partial: 0, none: 0 };
  for (const r of rows) if (r.engagement) summary[r.engagement]++;

  return {
    year,
    cutoffMonth: cutoff,
    feeModel: params.model,
    fee: params.fee,
    rows,
    summary,
    collected,
  };
}

/** Registra um pagamento: um lançamento no Caixa e os Períodos que ele cobre, de uma ou mais pessoas, em um ou dois anos. */
export async function payFees(actor: Actor, input: FeePaymentInput) {
  const { orgId } = actor;
  // Cada período leva o próprio ano: um mesmo PIX pode cobrir dezembro de um ano e janeiro do seguinte.
  const items = input.coverages.map((cv) => ({ ...cv, year: cv.year ?? input.year })).sort((a, b) => a.year - b.year);
  const personIds = items.map((cv) => cv.personId);
  const years = [...new Set(items.map((cv) => cv.year))].sort();
  const models = new Map(await Promise.all(years.map(async (y) => [y, (await yearParams(orgId, y)).model] as const)));
  const disabled = years.filter((y) => models.get(y) === "none");
  if (disabled.length) throw refuse("fees_disabled", 409, { details: disabled.map(String) });
  const multiYear = years.length > 1;
  const label = (m: number, y: number) => periodLabel(m, multiYear ? y : undefined);

  return withEntries(actor, async (entries, { tx }) => {
    const people = await tx
      .select({ id: schema.people.id, fullName: schema.people.fullName })
      .from(schema.people)
      .where(and(eq(schema.people.organizationId, orgId), inArray(schema.people.id, personIds)));
    if (people.length !== new Set(personIds).size) throw refuse("invalid_reference", 400);

    const members = await roll(orgId, tx);
    const nameOf = new Map(people.map((p) => [p.id, p.fullName]));

    // Só sócio ativo contribui, e só nos períodos do modelo do ano; de cooperador o valor deve ser lançado como doação.
    const notActive = items.flatMap((cv) => {
      const payable = payablePeriods(models.get(cv.year)!, members.activeMonths(cv.personId, cv.year));
      return cv.months
        .filter((m) => !payable.includes(m))
        .map((m) => `${nameOf.get(cv.personId)} (${label(m, cv.year)})`);
    });
    if (notActive.length) throw refuse("fee_not_active", 409, { details: notActive });

    const existing = await tx
      .select()
      .from(schema.feeCoverages)
      .where(and(inArray(schema.feeCoverages.year, years), inArray(schema.feeCoverages.personId, personIds)));
    const taken = items.flatMap((cv) =>
      cv.months
        .filter((m) => existing.some((e) => e.personId === cv.personId && e.year === cv.year && e.month === m))
        .map((m) => `${nameOf.get(cv.personId)} (${label(m, cv.year)})`),
    );
    if (taken.length) throw refuse("fee_already_paid", 409, { details: taken });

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
    const entry = await entries.create(
      {
        accountId: input.accountId,
        date: input.date,
        category: "monthly_fee",
        amount: input.amount,
        description,
        personId: new Set(personIds).size === 1 ? personIds[0] : null,
      },
      "monthly_fee",
      async (row) => ({
        coverages: await tx
          .insert(schema.feeCoverages)
          .values(
            items.flatMap((cv) =>
              cv.months.map((month) => ({
                organizationId: orgId,
                entryId: row.id,
                personId: cv.personId,
                year: cv.year,
                month,
              })),
            ),
          )
          .returning(),
      }),
    );
    return entry;
  });
}

/** Detalhe de um pagamento (clique no ✓ da grade), para conferir ou desfazer. */
export async function feePayment(orgId: string, id: string) {
  const [payment] = await db
    .select({
      id: schema.entries.id,
      date: schema.entries.date,
      amount: schema.entries.amount,
      description: schema.entries.description,
      accountName: schema.accounts.name,
    })
    .from(schema.entries)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.entries.accountId))
    .where(
      and(
        eq(schema.entries.organizationId, orgId),
        eq(schema.entries.id, id),
        eq(schema.entries.category, "monthly_fee"),
        isNull(schema.entries.deletedAt),
      ),
    );
  if (!payment) throw refuse("not_found", 404);
  const coverages = await db
    .select({ fullName: schema.people.fullName, year: schema.feeCoverages.year, month: schema.feeCoverages.month })
    .from(schema.feeCoverages)
    .innerJoin(schema.people, eq(schema.people.id, schema.feeCoverages.personId))
    .where(eq(schema.feeCoverages.entryId, id))
    .orderBy(schema.people.fullName, schema.feeCoverages.year, schema.feeCoverages.month);
  return { ...payment, coverages };
}
