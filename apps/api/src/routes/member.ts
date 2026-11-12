import { schema } from "@sm/db";
import { membershipOn, registrationSchema, today } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { db } from "../db";
import type { ResolveUserId } from "../tenancy";
import { feeOverview } from "./monthly-fees";

type MemberEnv = { Variables: { email: string } };
const orgParam = z.object({ orgId: z.uuid() });

// O sócio é reconhecido pelo e-mail do cadastro de pessoas; o link de acesso já provou que o e-mail é dele.
async function peopleOf(email: string, orgId?: string) {
  return db
    .select()
    .from(schema.people)
    .where(and(sql`lower(${schema.people.email}) = ${email.toLowerCase()}`, orgId ? eq(schema.people.organizationId, orgId) : undefined));
}

export function memberRoutes(resolveUserId: ResolveUserId) {
  const requireUser = createMiddleware<MemberEnv>(async (c, next) => {
    const userId = await resolveUserId(c.req.raw);
    if (!userId) return c.json({ error: "unauthenticated" }, 401);
    const [user] = await db.select({ email: schema.authUsers.email }).from(schema.authUsers).where(eq(schema.authUsers.id, userId));
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    c.set("email", user.email);
    await next();
  });

  return new Hono<MemberEnv>()
    .use(requireUser)
    .get("/", async (c) => {
      const people = await peopleOf(c.var.email);
      if (people.length === 0) return c.json([]);
      const [orgs, memberships] = await Promise.all([
        db.select().from(schema.organizations).where(inArray(schema.organizations.id, [...new Set(people.map((p) => p.organizationId))])),
        db.select().from(schema.memberships).where(inArray(schema.memberships.personId, people.map((p) => p.id))),
      ]);
      const byPerson = Map.groupBy(memberships, (m) => m.personId);
      return c.json(
        orgs.map((o) => ({
          organizationId: o.id,
          organizationName: o.name,
          people: people
            .filter((p) => p.organizationId === o.id)
            .map((p) => ({ personId: p.id, fullName: p.fullName, membershipType: membershipOn(byPerson.get(p.id) ?? [], today())?.type ?? null })),
        })),
      );
    })

    .get("/:orgId", zValidator("param", orgParam), async (c) => {
      const { orgId } = c.req.valid("param");
      const people = await peopleOf(c.var.email, orgId);
      if (people.length === 0) return c.json({ error: "forbidden" }, 403);
      const year = new Date().getFullYear();
      const now = today();
      const ids = new Set(people.map((p) => p.id));
      const [[org], fees, activities] = await Promise.all([
        db.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, orgId)),
        feeOverview(orgId, year),
        db
          .select({
            id: schema.activities.id,
            title: schema.activities.title,
            startDate: schema.activities.startDate,
            endDate: schema.activities.endDate,
            location: schema.activities.location,
          })
          .from(schema.activities)
          .where(
            and(
              eq(schema.activities.organizationId, orgId),
              or(gte(schema.activities.startDate, now), gte(schema.activities.endDate, now)),
            ),
          )
          .orderBy(asc(schema.activities.startDate))
          .limit(30),
      ]);
      // Só a própria linha da grade: o sócio não vê a situação dos outros.
      const ownFees = fees.rows.filter((r) => ids.has(r.personId)).map(({ personId, fullName, payable, paid, due, paidDue }) => ({ personId, fullName, payable, paid: Object.keys(paid).map(Number), due, paidDue }));
      return c.json({
        organizationName: org?.name ?? "",
        year,
        cutoffMonth: fees.cutoffMonth,
        feeModel: fees.feeModel,
        monthlyFee: fees.monthlyFee,
        annualFee: fees.annualFee,
        fees: ownFees,
        activities,
        profiles: people.map(({ organizationId: _o, createdAt: _c, updatedAt: _u, ...p }) => p),
      });
    })

    // Atualização do próprio cadastro: vira uma ficha que a diretoria aprova em "Fichas".
    .post("/:orgId/profile", zValidator("param", orgParam), zValidator("json", registrationSchema), async (c) => {
      const { orgId } = c.req.valid("param");
      if ((await peopleOf(c.var.email, orgId)).length === 0) return c.json({ error: "forbidden" }, 403);
      const { consent: _consent, website: _website, ...payload } = c.req.valid("json");
      // O e-mail que identifica o sócio não muda por aqui (mudaria quem ele é no sistema).
      await db.insert(schema.registrationRequests).values({ organizationId: orgId, payload: { ...payload, email: c.var.email } });
      return c.json({ ok: true }, 201);
    });
}
