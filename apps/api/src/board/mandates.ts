import { schema } from "@sm/db";
import type { MandateRole } from "@sm/shared";
import { and, eq } from "drizzle-orm";
import type { OrgWrite } from "../platform/org-write";

// Diretoria do ano atual ou a eleita para o próximo (a eleição acontece em outubro).
export const allowedYear = (year: number) => {
  const now = new Date().getFullYear();
  return year === now || year === now + 1;
};

// Inclui o mandato com registro no histórico. Usado aqui e ao lançar os eleitos de uma eleição.
export async function addMandate(
  { tx, orgId, audit }: OrgWrite,
  { user, role, year }: { user: { id: string; email: string }; role: MandateRole; year: number },
) {
  const [existing] = await tx
    .select()
    .from(schema.mandates)
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.userId, user.id), eq(schema.mandates.year, year)));
  if (existing) return { error: "already_in_board" as const };
  const [created] = await tx.insert(schema.mandates).values({ organizationId: orgId, userId: user.id, role, year }).returning();
  await audit({ entity: "mandate", entityId: created!.id, action: "create", after: { ...created, email: user.email } });
  return created!;
}
