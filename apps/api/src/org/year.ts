import { schema } from "@sm/db";
import type { SocialYearInput } from "@sm/shared";
import { and, count, desc, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// Parâmetros do ano social (Saldo inicial, modelo de Contribuição, ACI), decididos em plenária.

export const socialYears = (orgId: string) =>
  db
    .select()
    .from(schema.socialYears)
    .where(eq(schema.socialYears.organizationId, orgId))
    .orderBy(desc(schema.socialYears.year));

/** Qualquer membro da diretoria registra. */
export async function saveSocialYear(actor: Actor, year: number, input: SocialYearInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year));
    const [before] = await tx.select().from(schema.socialYears).where(where);
    // Pagamentos do modelo antigo sumiriam da grade do novo: é preciso desfazê-los antes de trocar.
    if (before && before.feeModel !== input.feeModel) {
      const [paid] = await tx
        .select({ n: count() })
        .from(schema.feeCoverages)
        .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year)));
      if (paid!.n > 0) throw refuse("fee_model_has_payments", 409, { count: paid!.n });
    }
    const [row] = before
      ? await tx
          .update(schema.socialYears)
          .set({ ...input, updatedAt: new Date() })
          .where(where)
          .returning()
      : await tx
          .insert(schema.socialYears)
          .values({ ...input, organizationId: orgId, year })
          .returning();
    await audit({ entity: "social_year", entityId: row!.id, action: before ? "update" : "create", before, after: row });
    return row!;
  });
}
