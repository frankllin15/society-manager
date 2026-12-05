import { schema } from "@sm/db";
import { type BoardMemberInput, isBoardYear, type MandateRole, today } from "@sm/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, lockOrganization, type OrgWrite, orgWrite } from "../platform/org-write";
import { isNoEmail } from "../platform/passwords";
import { refuse } from "../platform/refusal";

// A Diretoria de cada ano: quem tem mandato, com que cargo. Toda mudança passa por aqui, inclusive o lançamento dos eleitos.

/** Diretoria do ano atual ou a eleita para o próximo (isBoardYear no shared). */
export const allowedYear = (year: number) => isBoardYear(year, today());

export async function boardOfYear(orgId: string, year: number) {
  const rows = await db
    .select({
      id: schema.mandates.id,
      role: schema.mandates.role,
      year: schema.mandates.year,
      userId: schema.mandates.userId,
      email: schema.authUsers.email,
      name: schema.authUsers.name,
      username: schema.authUsers.username,
      // Nome do cadastro da sociedade, quando a conta está ligada a uma pessoa.
      personName: schema.people.fullName,
    })
    .from(schema.mandates)
    .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.mandates.userId))
    .leftJoin(
      schema.people,
      and(
        eq(schema.people.userId, schema.mandates.userId),
        eq(schema.people.organizationId, schema.mandates.organizationId),
      ),
    )
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.year, year)))
    .orderBy(asc(schema.mandates.role));
  return rows.map((r) => ({ ...r, email: isNoEmail(r.email) ? null : r.email }));
}

/** Inclui na Diretoria a pessoa do cadastro (que já tem acesso) ou um e-mail (ganha o usuário agora). */
export async function addToBoard(actor: Actor, { personId, email, role, year }: BoardMemberInput) {
  if (!allowedYear(year)) throw refuse("invalid_year", 400);
  return orgWrite(actor, async (w) => {
    const { tx, orgId } = w;
    let user: typeof schema.authUsers.$inferSelect | undefined;
    if (personId) {
      // Pessoa do cadastro: precisa ter o acesso gerado na ficha dela.
      const [person] = await tx
        .select()
        .from(schema.people)
        .where(and(eq(schema.people.organizationId, orgId), eq(schema.people.id, personId)));
      if (!person) throw refuse("not_found", 404);
      if (!person.userId) throw refuse("person_without_access", 409);
      [user] = await tx.select().from(schema.authUsers).where(eq(schema.authUsers.id, person.userId));
    } else {
      // Quem ainda não entrou no sistema ganha o usuário agora; o login por link encontra pelo e-mail.
      // O e-mail chega em minúsculas; a conta pode ter sido criada com maiúsculas.
      [user] = await tx.select().from(schema.authUsers).where(sql`lower(${schema.authUsers.email}) = ${email!}`);
      user ??= (
        await tx.insert(schema.authUsers).values({ id: crypto.randomUUID(), name: email!, email: email! }).returning()
      )[0]!;
    }
    if (!user) throw refuse("not_found", 404);

    const mandate = await addMandate(w, { user, role, year });
    const [org] = await tx
      .select({ name: schema.organizations.name })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, orgId));
    return { mandate, orgName: org!.name };
  });
}

/** Inclui o mandato com registro no Histórico, na transação de quem chama (incluir na Diretoria, lançar os eleitos). */
export async function addMandate(
  { tx, orgId, audit }: OrgWrite,
  { user, role, year }: { user: { id: string; email: string }; role: MandateRole; year: number },
) {
  // Trava a Diretoria: dois cliques ao mesmo tempo não criam dois presidentes.
  await lockOrganization(tx, orgId);
  const board = await tx
    .select()
    .from(schema.mandates)
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.year, year)));
  if (board.some((m) => m.userId === user.id)) throw refuse("already_in_board", 409);
  if (board.some((m) => m.role === role)) throw refuse("role_taken", 409);
  const [created] = await tx
    .insert(schema.mandates)
    .values({ organizationId: orgId, userId: user.id, role, year })
    .returning();
  await audit({ entity: "mandate", entityId: created!.id, action: "create", after: { ...created, email: user.email } });
  return created!;
}

export async function removeFromBoard(actor: Actor & { mandate: { id: string } }, id: string) {
  // Evita a sociedade ficar sem ninguém para administrar a diretoria.
  if (id === actor.mandate.id) throw refuse("cannot_remove_self", 409);
  await orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.id, id));
    const [before] = await tx.delete(schema.mandates).where(where).returning();
    if (!before) throw refuse("not_found", 404);
    // As diretorias anteriores ficam para consulta (a recusa desfaz a exclusão).
    if (!allowedYear(before.year)) throw refuse("invalid_year", 400);
    await audit({ entity: "mandate", entityId: id, action: "delete", before });
  });
}

/** Trocar o cargo: qualquer membro da Diretoria pode, inclusive o próprio (o cargo não muda o que cada um pode fazer). */
export async function changeRole(actor: Actor, id: string, role: MandateRole) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.id, id));
    const [before] = await tx.select().from(schema.mandates).where(where);
    if (!before) throw refuse("not_found", 404);
    // Como incluir e remover: só a diretoria do ano atual e a eleita; as anteriores ficam para consulta.
    if (!allowedYear(before.year)) throw refuse("invalid_year", 400);
    await lockOrganization(tx, orgId);
    const [holder] = await tx
      .select()
      .from(schema.mandates)
      .where(
        and(
          eq(schema.mandates.organizationId, orgId),
          eq(schema.mandates.year, before.year),
          eq(schema.mandates.role, role),
        ),
      );
    if (holder && holder.id !== id) throw refuse("role_taken", 409);
    const [after] = await tx.update(schema.mandates).set({ role }).where(where).returning();
    await audit({ entity: "mandate", entityId: id, action: "update", before, after });
    return after!;
  });
}
