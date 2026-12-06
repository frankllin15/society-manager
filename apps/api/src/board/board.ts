import { schema } from "@sm/db";
import { type BoardMemberInput, isBoardYear, type MandateRole, today } from "@sm/shared";
import { and, asc, eq, isNull, notInArray, or, sql } from "drizzle-orm";
import { db, type Tx } from "../platform/db";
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
      personId: schema.mandates.personId,
      email: schema.authUsers.email,
      name: schema.authUsers.name,
      username: schema.authUsers.username,
      // Nome do cadastro da sociedade: o da pessoa do mandato ou o da pessoa ligada à conta.
      personName: schema.people.fullName,
    })
    .from(schema.mandates)
    .leftJoin(schema.authUsers, eq(schema.authUsers.id, schema.mandates.userId))
    .leftJoin(
      schema.people,
      and(
        eq(schema.people.organizationId, schema.mandates.organizationId),
        or(eq(schema.people.id, schema.mandates.personId), eq(schema.people.userId, schema.mandates.userId)),
      ),
    )
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.year, year)))
    .orderBy(asc(schema.mandates.role));
  return rows.map((r) => ({ ...r, email: r.email && !isNoEmail(r.email) ? r.email : null }));
}

/** Inclui na Diretoria a pessoa do cadastro (com ou sem acesso) ou um e-mail (ganha o usuário agora). */
export async function addToBoard(actor: Actor, { personId, email, role, year }: BoardMemberInput) {
  if (!allowedYear(year)) throw refuse("invalid_year", 400);
  return orgWrite(actor, async (w) => {
    const { tx, orgId } = w;
    let user: typeof schema.authUsers.$inferSelect | undefined;
    let person: typeof schema.people.$inferSelect | undefined;
    if (personId) {
      // Pessoa do cadastro: sem acesso, ocupa o cargo e entra no sistema quando o acesso for gerado na ficha.
      [person] = await tx
        .select()
        .from(schema.people)
        .where(and(eq(schema.people.organizationId, orgId), eq(schema.people.id, personId)));
      if (!person) throw refuse("not_found", 404);
      if (person.userId)
        [user] = await tx.select().from(schema.authUsers).where(eq(schema.authUsers.id, person.userId));
    } else {
      // Quem ainda não entrou no sistema ganha o usuário agora; o login por link encontra pelo e-mail.
      // O e-mail chega em minúsculas; a conta pode ter sido criada com maiúsculas.
      [user] = await tx.select().from(schema.authUsers).where(sql`lower(${schema.authUsers.email}) = ${email!}`);
      user ??= (
        await tx.insert(schema.authUsers).values({ id: crypto.randomUUID(), name: email!, email: email! }).returning()
      )[0]!;
    }

    const mandate = await addMandate(w, { user, person, role, year });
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
  {
    user,
    person,
    role,
    year,
  }: {
    user?: { id: string; email: string };
    person?: { id: string; fullName: string };
    role: MandateRole;
    year: number;
  },
) {
  // Trava a Diretoria: dois cliques ao mesmo tempo não criam dois presidentes.
  await lockOrganization(tx, orgId);
  const board = await tx
    .select()
    .from(schema.mandates)
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.year, year)));
  if (board.some((m) => (user && m.userId === user.id) || (person && m.personId === person.id)))
    throw refuse("already_in_board", 409);
  if (board.some((m) => m.role === role)) throw refuse("role_taken", 409);
  const [created] = await tx
    .insert(schema.mandates)
    .values({ organizationId: orgId, userId: user?.id ?? null, personId: person?.id ?? null, role, year })
    .returning();
  await audit({
    entity: "mandate",
    entityId: created!.id,
    action: "create",
    after: { ...created, name: person?.fullName ?? (await holderName(tx, created!)) },
  });
  return created!;
}

/** Nome de quem tem o mandato, para o Histórico: o cadastro da pessoa ou, sem ele, o nome da conta. */
async function holderName(tx: Tx, m: { organizationId: string; personId: string | null; userId: string | null }) {
  const [person] = await tx
    .select({ name: schema.people.fullName })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, m.organizationId),
        m.personId ? eq(schema.people.id, m.personId) : eq(schema.people.userId, m.userId!),
      ),
    );
  if (person || !m.userId) return person?.name ?? null;
  const [user] = await tx
    .select({ name: schema.authUsers.name })
    .from(schema.authUsers)
    .where(eq(schema.authUsers.id, m.userId));
  return user?.name ?? null;
}

/** Gerar o acesso de quem já tem cargo sem login: os mandatos da pessoa passam a dar acesso. */
export async function linkMandates(tx: Tx, orgId: string, personId: string, userId: string) {
  // Ano em que a conta já tem cargo (ex.: incluída pelo e-mail) fica como está: um cargo por pessoa no ano.
  const taken = await tx
    .select({ year: schema.mandates.year })
    .from(schema.mandates)
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.userId, userId)));
  await tx
    .update(schema.mandates)
    .set({ userId })
    .where(
      and(
        eq(schema.mandates.organizationId, orgId),
        eq(schema.mandates.personId, personId),
        isNull(schema.mandates.userId),
        taken.length
          ? notInArray(
              schema.mandates.year,
              taken.map((t) => t.year),
            )
          : undefined,
      ),
    );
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
    await audit({
      entity: "mandate",
      entityId: id,
      action: "delete",
      before: { ...before, name: await holderName(tx, before) },
    });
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
    const name = await holderName(tx, before);
    await audit({
      entity: "mandate",
      entityId: id,
      action: "update",
      before: { ...before, name },
      after: { ...after, name },
    });
    return after!;
  });
}
