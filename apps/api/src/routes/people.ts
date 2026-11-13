import { schema } from "@sm/db";
import { membershipChangeSchema, membershipLeaveSchema, nameKey, openMembership, personDonationSchema, personSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

type Membership = typeof schema.memberships.$inferSelect;

const idParam = z.object({ id: z.uuid() });
const createSchema = personSchema.extend({ membership: membershipChangeSchema.optional() });
const importSchema = z.object({ people: z.array(createSchema).min(1).max(500) });

const personWhere = (orgId: string, id: string) =>
  and(eq(schema.people.organizationId, orgId), eq(schema.people.id, id));

const donationParam = idParam.extend({ year: z.coerce.number().int().min(2000).max(2100) });
const donationWhere = (orgId: string, personId: string, year: number) =>
  and(eq(schema.personDonations.organizationId, orgId), eq(schema.personDonations.personId, personId), eq(schema.personDonations.year, year));

async function membershipsOf(orgId: string, personId: string) {
  return db
    .select()
    .from(schema.memberships)
    .where(and(eq(schema.memberships.organizationId, orgId), eq(schema.memberships.personId, personId)))
    .orderBy(asc(schema.memberships.enrolledAt));
}

export const peopleRoutes = new Hono<TenantEnv>()
  // Importação em lote: tudo ou nada; quem já existe (mesmo nome, ignorando acento e maiúscula) é pulado.
  .post("/import", zValidator("json", importSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const result = await db.transaction(async (tx) => {
      const existing = await tx.select({ fullName: schema.people.fullName }).from(schema.people).where(eq(schema.people.organizationId, orgId));
      const taken = new Set(existing.map((p) => nameKey(p.fullName)));
      const created: string[] = [];
      const skipped: string[] = [];
      for (const { membership, ...input } of c.req.valid("json").people) {
        const key = nameKey(input.fullName);
        if (taken.has(key)) {
          skipped.push(input.fullName);
          continue;
        }
        taken.add(key);
        const [person] = await tx.insert(schema.people).values({ ...input, organizationId: orgId }).returning();
        const [m] = membership
          ? await tx
              .insert(schema.memberships)
              .values({ organizationId: orgId, personId: person!.id, type: membership.type, enrolledAt: membership.date })
              .returning()
          : [];
        await audit(tx, {
          organizationId: orgId,
          userId: mandate.userId,
          entity: "person",
          entityId: person!.id,
          action: "create",
          after: { ...person, membership: m ?? null, source: "import" },
        });
        created.push(input.fullName);
      }
      return { created, skipped };
    });
    return c.json(result, 201);
  })

  .get("/", async (c) => {
    const { orgId } = c.var;
    const [people, memberships] = await Promise.all([
      db.select().from(schema.people).where(eq(schema.people.organizationId, orgId)).orderBy(asc(schema.people.fullName)),
      db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId)),
    ]);
    const byPerson = Map.groupBy(memberships, (m) => m.personId);
    return c.json(
      people.map((p) => {
        const history = byPerson.get(p.id) ?? [];
        return { ...p, currentMembership: openMembership(history) ?? null, everMember: history.length > 0 };
      }),
    );
  })

  .get("/:id", zValidator("param", idParam), async (c) => {
    const { orgId } = c.var;
    const { id } = c.req.valid("param");
    const [person] = await db.select().from(schema.people).where(personWhere(orgId, id));
    if (!person) return c.json({ error: "not_found" }, 404);
    return c.json({ ...person, memberships: await membershipsOf(orgId, id) });
  })

  .post("/", zValidator("json", createSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { membership, ...input } = c.req.valid("json");
    const person = await db.transaction(async (tx) => {
      const [person] = await tx.insert(schema.people).values({ ...input, organizationId: orgId }).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "person", entityId: person!.id, action: "create", after: person });
      if (membership) {
        const [m] = await tx
          .insert(schema.memberships)
          .values({ organizationId: orgId, personId: person!.id, type: membership.type, enrolledAt: membership.date })
          .returning();
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "membership", entityId: m!.id, action: "create", after: m });
      }
      return person!;
    });
    return c.json(person, 201);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", personSchema.partial()), async (c) => {
    const { orgId, mandate } = c.var;
    const where = personWhere(orgId, c.req.valid("param").id);
    const person = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.people).where(where);
      if (!before) return null;
      const [row] = await tx.update(schema.people).set({ ...c.req.valid("json"), updatedAt: new Date() }).where(where).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "person", entityId: row!.id, action: "update", before, after: row });
      return row!;
    });
    return person ? c.json(person) : c.json({ error: "not_found" }, 404);
  })

  // Arrolar ou mudar de tipo: encerra o vínculo aberto na data e abre um novo, mantendo o histórico.
  .post("/:id/memberships", zValidator("param", idParam), zValidator("json", membershipChangeSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { id } = c.req.valid("param");
    const { type, date } = c.req.valid("json");
    const result = await db.transaction(async (tx) => {
      const [person] = await tx.select().from(schema.people).where(personWhere(orgId, id));
      if (!person) return { error: "not_found" as const };
      const history = await tx
        .select()
        .from(schema.memberships)
        .where(and(eq(schema.memberships.organizationId, orgId), eq(schema.memberships.personId, id)));
      const open = openMembership(history);
      if (open?.type === type) return { error: "membership_unchanged" as const };
      if (history.some((m) => m.enrolledAt > date || (m.leftAt !== null && m.leftAt > date))) {
        return { error: "membership_date_conflict" as const };
      }
      // Mesmo dia do início: é correção do tipo, não um novo período (evitaria um vínculo de zero dias).
      if (open && open.enrolledAt === date) {
        const [fixed] = await tx
          .update(schema.memberships)
          .set({ type, updatedAt: new Date() })
          .where(eq(schema.memberships.id, open.id))
          .returning();
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "membership", entityId: open.id, action: "update", before: open, after: fixed });
        return { membership: fixed! };
      }
      if (open) await closeMembership(tx, open, date, orgId, mandate.userId);
      const [created] = await tx
        .insert(schema.memberships)
        .values({ organizationId: orgId, personId: id, type, enrolledAt: date })
        .returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "membership", entityId: created!.id, action: "create", after: created });
      return { membership: created! };
    });
    if ("error" in result) return c.json({ error: result.error }, result.error === "not_found" ? 404 : 409);
    return c.json(result.membership, 201);
  })

  .post("/:id/memberships/leave", zValidator("param", idParam), zValidator("json", membershipLeaveSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { id } = c.req.valid("param");
    const { date } = c.req.valid("json");
    const result = await db.transaction(async (tx) => {
      const history = await tx
        .select()
        .from(schema.memberships)
        .where(and(eq(schema.memberships.organizationId, orgId), eq(schema.memberships.personId, id)));
      const open = openMembership(history);
      if (!open) return { error: "not_found" as const };
      if (date <= open.enrolledAt) return { error: "membership_date_conflict" as const };
      return { membership: await closeMembership(tx, open, date, orgId, mandate.userId) };
    });
    if ("error" in result) return c.json({ error: result.error }, result.error === "not_found" ? 404 : 409);
    return c.json(result.membership);
  })

  // Doações feitas no ano (estatística anual). Sem registro, devolve a lista vazia.
  .get("/:id/donations/:year", zValidator("param", donationParam), async (c) => {
    const { orgId } = c.var;
    const { id, year } = c.req.valid("param");
    const [person] = await db.select({ id: schema.people.id }).from(schema.people).where(personWhere(orgId, id));
    if (!person) return c.json({ error: "not_found" }, 404);
    const [row] = await db.select().from(schema.personDonations).where(donationWhere(orgId, id, year));
    return c.json({ year, items: row?.items ?? [], other: row?.other ?? null });
  })

  .put("/:id/donations/:year", zValidator("param", donationParam), zValidator("json", personDonationSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, year } = c.req.valid("param");
    const input = c.req.valid("json");
    const saved = await db.transaction(async (tx) => {
      const [person] = await tx.select({ id: schema.people.id }).from(schema.people).where(personWhere(orgId, id));
      if (!person) return null;
      const [before] = await tx.select().from(schema.personDonations).where(donationWhere(orgId, id, year));
      const values = { items: [...new Set(input.items)], other: input.other ?? null };
      const [row] = before
        ? await tx.update(schema.personDonations).set({ ...values, updatedAt: new Date() }).where(eq(schema.personDonations.id, before.id)).returning()
        : await tx.insert(schema.personDonations).values({ organizationId: orgId, personId: id, year, ...values }).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "person_donation", entityId: row!.id, action: before ? "update" : "create", before, after: row });
      return row!;
    });
    return saved ? c.json({ year, items: saved.items, other: saved.other }) : c.json({ error: "not_found" }, 404);
  });

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function closeMembership(tx: Tx, open: Membership, date: string, orgId: string, userId: string) {
  const [closed] = await tx
    .update(schema.memberships)
    .set({ leftAt: date, updatedAt: new Date() })
    .where(eq(schema.memberships.id, open.id))
    .returning();
  await audit(tx, { organizationId: orgId, userId, entity: "membership", entityId: open.id, action: "update", before: open, after: closed });
  return closed!;
}
