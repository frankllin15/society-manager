import { schema } from "@sm/db";
import { nameKey, personSchema, registrationApproveSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

const idParam = z.object({ id: z.uuid() });
const newToken = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");

async function setToken(orgId: string, userId: string, token: string | null) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.organizations).where(eq(schema.organizations.id, orgId));
    await tx.update(schema.organizations).set({ registrationToken: token, updatedAt: new Date() }).where(eq(schema.organizations.id, orgId));
    // O segredo não vai para o histórico: só se o link foi trocado ou desativado.
    await audit(tx, {
      organizationId: orgId,
      userId,
      entity: "registration_link",
      entityId: orgId,
      action: "update",
      before: { enabled: before?.registrationToken != null },
      after: { enabled: token !== null, regenerated: token !== null },
    });
  });
}

export const registrationRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => {
    const { orgId } = c.var;
    const [[org], requests, people] = await Promise.all([
      db.select({ token: schema.organizations.registrationToken }).from(schema.organizations).where(eq(schema.organizations.id, orgId)),
      db
        .select()
        .from(schema.registrationRequests)
        .where(eq(schema.registrationRequests.organizationId, orgId))
        .orderBy(desc(schema.registrationRequests.createdAt))
        .limit(200),
      db
        .select({ id: schema.people.id, fullName: schema.people.fullName, email: schema.people.email })
        .from(schema.people)
        .where(eq(schema.people.organizationId, orgId)),
    ]);
    // Sugere a pessoa já cadastrada com o mesmo nome ou e-mail, para atualizar em vez de duplicar.
    const byName = new Map(people.map((p) => [nameKey(p.fullName), p]));
    const byEmail = new Map(people.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p]));
    return c.json({
      token: org?.token ?? null,
      requests: requests.map((r) => {
        const payload = r.payload as { fullName: string; email?: string | null };
        const match = byName.get(nameKey(payload.fullName)) ?? (payload.email ? byEmail.get(payload.email.toLowerCase()) : undefined);
        return { ...r, payload: r.payload as Record<string, unknown>, suggestedPerson: match ? { id: match.id, fullName: match.fullName } : null };
      }),
    });
  })

  .post("/link", async (c) => {
    const token = newToken();
    await setToken(c.var.orgId, c.var.mandate.userId, token);
    return c.json({ token }, 201);
  })

  .delete("/link", async (c) => {
    await setToken(c.var.orgId, c.var.mandate.userId, null);
    return c.json({ ok: true });
  })

  .post("/:id/approve", zValidator("param", idParam), zValidator("json", registrationApproveSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { id } = c.req.valid("param");
    const { personId } = c.req.valid("json");
    const result = await db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(schema.registrationRequests)
        .where(and(eq(schema.registrationRequests.organizationId, orgId), eq(schema.registrationRequests.id, id), eq(schema.registrationRequests.status, "pending")));
      if (!request) return { error: "not_found" as const };
      const data = personSchema.parse(request.payload);

      let person: typeof schema.people.$inferSelect;
      if (personId) {
        const where = and(eq(schema.people.organizationId, orgId), eq(schema.people.id, personId));
        const [before] = await tx.select().from(schema.people).where(where);
        if (!before) return { error: "not_found" as const };
        // A ficha só preenche ou corrige o que veio preenchido; campo em branco não apaga o cadastro.
        const changes = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined));
        [person] = (await tx.update(schema.people).set({ ...changes, updatedAt: new Date() }).where(where).returning()) as [typeof person];
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "person", entityId: person.id, action: "update", before, after: { ...person, source: "registration" } });
      } else {
        [person] = (await tx.insert(schema.people).values({ ...data, organizationId: orgId }).returning()) as [typeof person];
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "person", entityId: person.id, action: "create", after: { ...person, source: "registration" } });
      }
      await tx
        .update(schema.registrationRequests)
        .set({ status: "approved", personId: person.id, reviewedBy: mandate.userId, reviewedAt: new Date() })
        .where(eq(schema.registrationRequests.id, id));
      return { person };
    });
    if ("error" in result) return c.json({ error: result.error }, 404);
    return c.json(result.person);
  })

  .post("/:id/reject", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const [row] = await db
      .update(schema.registrationRequests)
      .set({ status: "rejected", reviewedBy: mandate.userId, reviewedAt: new Date() })
      .where(
        and(
          eq(schema.registrationRequests.organizationId, orgId),
          eq(schema.registrationRequests.id, c.req.valid("param").id),
          ne(schema.registrationRequests.status, "approved"),
        ),
      )
      .returning();
    return row ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
