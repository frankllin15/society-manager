import { schema } from "@sm/db";
import {
  type MembershipChangeInput,
  membershipChange,
  membershipLeave,
  membershipStatus,
  nameKey,
  type PersonDonationInput,
  type PersonInput,
  today,
} from "@sm/shared";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { withEntries } from "../cash/entries";
import { db } from "../platform/db";
import { type Actor, type OrgWrite, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";
import { accessOf } from "./access";

// O cadastro de pessoas da Sociedade, os Vínculos de cada uma e as doações do ano.

type Membership = typeof schema.memberships.$inferSelect;
export type NewPerson = PersonInput & { membership?: MembershipChangeInput };

const personWhere = (orgId: string, id: string) =>
  and(eq(schema.people.organizationId, orgId), eq(schema.people.id, id));
const membershipsWhere = (orgId: string, personId: string) =>
  and(eq(schema.memberships.organizationId, orgId), eq(schema.memberships.personId, personId));
const donationWhere = (orgId: string, personId: string, year: number) =>
  and(
    eq(schema.personDonations.organizationId, orgId),
    eq(schema.personDonations.personId, personId),
    eq(schema.personDonations.year, year),
  );

export async function listPeople(orgId: string) {
  const [people, memberships] = await Promise.all([
    db.select().from(schema.people).where(eq(schema.people.organizationId, orgId)).orderBy(asc(schema.people.fullName)),
    db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId)),
  ]);
  const byPerson = Map.groupBy(memberships, (m) => m.personId);
  const date = today();
  return people.map((p) => ({ ...p, status: membershipStatus(byPerson.get(p.id) ?? [], date) }));
}

/** A ficha: o cadastro, os Vínculos em ordem, a situação de Sócio hoje e a do acesso. */
export async function personDetail(orgId: string, id: string) {
  const [person] = await db.select().from(schema.people).where(personWhere(orgId, id));
  if (!person) throw refuse("not_found", 404);
  const memberships = await db
    .select()
    .from(schema.memberships)
    .where(membershipsWhere(orgId, id))
    .orderBy(asc(schema.memberships.enrolledAt));
  return {
    ...person,
    memberships,
    status: membershipStatus(memberships, today()),
    access: await accessOf(person.userId),
  };
}

/** Importação em lote: tudo ou nada. Quem já existe (mesmo nome, ignorando acento e maiúscula) não é duplicado:
 *  completa só o que está em branco no cadastro e arrola quem ainda não tem vínculo (ex.: quem criou a sociedade). */
export async function importPeople(actor: Actor, people: NewPerson[]) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const existing = await tx.select().from(schema.people).where(eq(schema.people.organizationId, orgId));
    const byKey = new Map(existing.map((p) => [nameKey(p.fullName), p]));
    const created: string[] = [];
    const updated: string[] = [];
    const skipped: string[] = [];
    for (const { membership, ...input } of people) {
      const key = nameKey(input.fullName);
      const found = byKey.get(key);
      if (found) {
        const blanks = Object.fromEntries(
          Object.entries(input).filter(([k, v]) => {
            const current = found[k as keyof typeof found];
            const blank = current === null || (Array.isArray(current) && current.length === 0);
            return v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length) && blank;
          }),
        );
        const [enrolled] = await tx
          .select({ id: schema.memberships.id })
          .from(schema.memberships)
          .where(membershipsWhere(orgId, found.id));
        const enroll = membership && !enrolled;
        if (!Object.keys(blanks).length && !enroll) {
          skipped.push(input.fullName);
          continue;
        }
        const [after] = Object.keys(blanks).length
          ? await tx
              .update(schema.people)
              .set({ ...blanks, updatedAt: new Date() })
              .where(eq(schema.people.id, found.id))
              .returning()
          : [found];
        const [m] = enroll
          ? await tx
              .insert(schema.memberships)
              .values({ organizationId: orgId, personId: found.id, type: membership.type, enrolledAt: membership.date })
              .returning()
          : [];
        await audit({
          entity: "person",
          entityId: found.id,
          action: "update",
          before: found,
          after: { ...after, ...(m ? { membership: m } : {}), source: "import" },
        });
        byKey.set(key, after!);
        updated.push(input.fullName);
        continue;
      }
      const [person] = await tx
        .insert(schema.people)
        .values({ ...input, organizationId: orgId })
        .returning();
      byKey.set(key, person!);
      const [m] = membership
        ? await tx
            .insert(schema.memberships)
            .values({ organizationId: orgId, personId: person!.id, type: membership.type, enrolledAt: membership.date })
            .returning()
        : [];
      await audit({
        entity: "person",
        entityId: person!.id,
        action: "create",
        after: { ...person, membership: m ?? null, source: "import" },
      });
      created.push(input.fullName);
    }
    return { created, updated, skipped };
  });
}

export async function createPerson(actor: Actor, { membership, ...input }: NewPerson) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [person] = await tx
      .insert(schema.people)
      .values({ ...input, organizationId: orgId })
      .returning();
    await audit({ entity: "person", entityId: person!.id, action: "create", after: person });
    if (membership) {
      const [m] = await tx
        .insert(schema.memberships)
        .values({ organizationId: orgId, personId: person!.id, type: membership.type, enrolledAt: membership.date })
        .returning();
      await audit({ entity: "membership", entityId: m!.id, action: "create", after: m });
    }
    return person!;
  });
}

export async function updatePerson(actor: Actor, id: string, input: Partial<PersonInput>) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = personWhere(orgId, id);
    const [before] = await tx.select().from(schema.people).where(where);
    if (!before) throw refuse("not_found", 404);
    const [row] = await tx
      .update(schema.people)
      .set({ ...input, updatedAt: new Date() })
      .where(where)
      .returning();
    await audit({ entity: "person", entityId: row!.id, action: "update", before, after: row });
    return row!;
  });
}

/** Remover o cadastro (ex.: pessoa cadastrada duas vezes). Quem tem lançamento ou contribuição no Caixa fica:
 *  apagar quebraria o histórico financeiro. Nesse caso, o certo é desarrolar. */
export async function removePerson(actor: Actor, id: string) {
  await withEntries(actor, async (entries, { tx, orgId, audit }) => {
    const [person] = await tx.select().from(schema.people).where(personWhere(orgId, id));
    if (!person) throw refuse("not_found", 404);
    // Só contam os lançamentos que ainda estão no Caixa; os excluídos ficam guardados só para o histórico.
    const [money] = await tx
      .select({ n: count() })
      .from(schema.entries)
      .where(
        and(
          eq(schema.entries.organizationId, orgId),
          eq(schema.entries.personId, id),
          isNull(schema.entries.deletedAt),
        ),
      );
    const [fees] = await tx
      .select({ n: count() })
      .from(schema.feeCoverages)
      .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.personId, id)));
    if (money!.n > 0 || fees!.n > 0) throw refuse("person_has_money", 409);
    const [board] = await tx
      .select({ n: count() })
      .from(schema.mandates)
      .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.personId, id)));
    if (board!.n > 0) throw refuse("person_in_board", 409);

    // O que é só desta pessoa sai junto; a ficha recebida que a criou continua, sem a ligação.
    const memberships = await tx.delete(schema.memberships).where(membershipsWhere(orgId, id)).returning();
    for (const m of memberships) {
      await audit({ entity: "membership", entityId: m.id, action: "delete", before: m });
    }
    await tx
      .delete(schema.activityAttendance)
      .where(and(eq(schema.activityAttendance.organizationId, orgId), eq(schema.activityAttendance.personId, id)));
    await tx
      .delete(schema.personDonations)
      .where(and(eq(schema.personDonations.organizationId, orgId), eq(schema.personDonations.personId, id)));
    // Lançamentos já excluídos perdem a ligação (o histórico guarda a cópia completa deles).
    await entries.unlink("personId", id);
    await tx
      .update(schema.registrationRequests)
      .set({ personId: null })
      .where(and(eq(schema.registrationRequests.organizationId, orgId), eq(schema.registrationRequests.personId, id)));
    await tx.delete(schema.people).where(eq(schema.people.id, id));
    await audit({ entity: "person", entityId: id, action: "delete", before: person });
  });
}

/** Arrolar ou mudar de tipo: encerra o Vínculo aberto na data e abre um novo, mantendo o histórico. */
export async function changeMembership(actor: Actor, personId: string, { type, date }: MembershipChangeInput) {
  return orgWrite(actor, async (w) => {
    const { tx, orgId, audit } = w;
    const [person] = await tx.select().from(schema.people).where(personWhere(orgId, personId));
    if (!person) throw refuse("not_found", 404);
    const plan = membershipChange(
      await tx.select().from(schema.memberships).where(membershipsWhere(orgId, personId)),
      type,
      date,
    );
    if (plan.kind === "refuse") throw refuse(plan.code, 409);
    if (plan.kind === "fix") {
      const [fixed] = await tx
        .update(schema.memberships)
        .set({ type, updatedAt: new Date() })
        .where(eq(schema.memberships.id, plan.open.id))
        .returning();
      await audit({ entity: "membership", entityId: plan.open.id, action: "update", before: plan.open, after: fixed });
      return fixed!;
    }
    if (plan.close) await closeMembership(w, plan.close, date);
    const [created] = await tx
      .insert(schema.memberships)
      .values({ organizationId: orgId, personId, type, enrolledAt: date })
      .returning();
    await audit({ entity: "membership", entityId: created!.id, action: "create", after: created });
    return created!;
  });
}

/** Desarrolar: encerra o Vínculo aberto na data. */
export async function leaveMembership(actor: Actor, personId: string, date: string) {
  return orgWrite(actor, async (w) => {
    const plan = membershipLeave(
      await w.tx.select().from(schema.memberships).where(membershipsWhere(w.orgId, personId)),
      date,
    );
    if (plan.kind === "refuse") throw refuse(plan.code, plan.code === "not_found" ? 404 : 409);
    return closeMembership(w, plan.open, date);
  });
}

async function closeMembership({ tx, audit }: OrgWrite, open: Membership, date: string) {
  const [closed] = await tx
    .update(schema.memberships)
    .set({ leftAt: date, updatedAt: new Date() })
    .where(eq(schema.memberships.id, open.id))
    .returning();
  await audit({ entity: "membership", entityId: open.id, action: "update", before: open, after: closed });
  return closed!;
}

/** Doações feitas no ano (estatística anual). Sem registro, a lista vem vazia. */
export async function donationsOf(orgId: string, personId: string, year: number) {
  const [person] = await db.select({ id: schema.people.id }).from(schema.people).where(personWhere(orgId, personId));
  if (!person) throw refuse("not_found", 404);
  const [row] = await db
    .select()
    .from(schema.personDonations)
    .where(donationWhere(orgId, personId, year));
  return { year, items: row?.items ?? [], other: row?.other ?? null };
}

export async function saveDonations(actor: Actor, personId: string, year: number, input: PersonDonationInput) {
  const saved = await orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [person] = await tx.select({ id: schema.people.id }).from(schema.people).where(personWhere(orgId, personId));
    if (!person) throw refuse("not_found", 404);
    const [before] = await tx
      .select()
      .from(schema.personDonations)
      .where(donationWhere(orgId, personId, year));
    const values = { items: [...new Set(input.items)], other: input.other ?? null };
    const [row] = before
      ? await tx
          .update(schema.personDonations)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(schema.personDonations.id, before.id))
          .returning()
      : await tx
          .insert(schema.personDonations)
          .values({ organizationId: orgId, personId, year, ...values })
          .returning();
    await audit({
      entity: "person_donation",
      entityId: row!.id,
      action: before ? "update" : "create",
      before,
      after: row,
    });
    return row!;
  });
  return { year, items: saved.items, other: saved.other };
}
