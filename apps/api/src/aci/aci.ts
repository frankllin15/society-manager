import { schema } from "@sm/db";
import { and, eq } from "drizzle-orm";
import { cashBook } from "../cash/cash-book";
import { roll } from "../people/roll";
import { db } from "../platform/db";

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
