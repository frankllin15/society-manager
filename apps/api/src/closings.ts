import { schema } from "@sm/db";
import { and, eq, or } from "drizzle-orm";
import { db } from "./db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Primeiro mês fechado entre as datas (AAAA-MM-DD), como "03/2025"; null se todas estão em meses abertos. */
export async function closedMonthAmong(tx: Tx | typeof db, orgId: string, dates: (string | undefined)[]) {
  const months = [...new Set(dates.filter((d): d is string => !!d).map((d) => d.slice(0, 7)))];
  if (months.length === 0) return null;
  const [closed] = await tx
    .select({ year: schema.monthClosings.year, month: schema.monthClosings.month })
    .from(schema.monthClosings)
    .where(
      and(
        eq(schema.monthClosings.organizationId, orgId),
        or(...months.map((m) => and(eq(schema.monthClosings.year, Number(m.slice(0, 4))), eq(schema.monthClosings.month, Number(m.slice(5, 7)))))),
      ),
    )
    .limit(1);
  return closed ? `${String(closed.month).padStart(2, "0")}/${closed.year}` : null;
}
