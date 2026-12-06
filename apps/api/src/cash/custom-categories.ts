import { schema } from "@sm/db";
import type { CustomCategoryInput } from "@sm/shared";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";
import { withEntries } from "./entries";

// Categorias próprias da sociedade: nomes sobre as categorias fixas, para organizar o Caixa.

const T = schema.customCategories;
const where = (orgId: string, id: string) => and(eq(T.organizationId, orgId), eq(T.id, id));

export const listCustomCategories = (orgId: string) =>
  db.select().from(T).where(eq(T.organizationId, orgId)).orderBy(asc(T.name));

export async function createCustomCategory(actor: Actor, input: CustomCategoryInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [taken] = await tx
      .select()
      .from(T)
      .where(and(eq(T.organizationId, orgId), eq(T.name, input.name)));
    if (taken) throw refuse("custom_category_taken", 409);
    const [row] = await tx
      .insert(T)
      .values({ ...input, organizationId: orgId })
      .returning();
    await audit({ entity: "custom_category", entityId: row!.id, action: "create", after: row });
    return row!;
  });
}

/** Só o nome muda: trocar a base mudaria a categoria de lançamentos já feitos sem ninguém ver. */
export async function renameCustomCategory(actor: Actor, id: string, name: string) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [before] = await tx.select().from(T).where(where(orgId, id));
    if (!before) throw refuse("not_found", 404);
    const [taken] = await tx
      .select()
      .from(T)
      .where(and(eq(T.organizationId, orgId), eq(T.name, name)));
    if (taken && taken.id !== id) throw refuse("custom_category_taken", 409);
    const [row] = await tx.update(T).set({ name, updatedAt: new Date() }).where(where(orgId, id)).returning();
    await audit({ entity: "custom_category", entityId: id, action: "update", before, after: row });
    return row!;
  });
}

/** Excluir solta os lançamentos, que ficam com a categoria fixa. Com lançamento em mês fechado, não exclui. */
export async function removeCustomCategory(actor: Actor, id: string) {
  await withEntries(actor, async (entries, { tx, orgId, audit }) => {
    const [before] = await tx.select().from(T).where(where(orgId, id));
    if (!before) throw refuse("not_found", 404);
    await entries.unlink("customCategoryId", id);
    await tx.delete(T).where(where(orgId, id));
    await audit({ entity: "custom_category", entityId: id, action: "delete", before });
  });
}
