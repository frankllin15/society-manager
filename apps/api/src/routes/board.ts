import { schema } from "@sm/db";
import { boardMemberSchema, roleLabels } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import { boardInviteMail, sendMail } from "../mailer";
import type { TenantEnv } from "../tenancy";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const idParam = z.object({ id: z.uuid() });

// Diretoria do ano atual ou a eleita para o próximo (a eleição acontece em outubro).
const allowedYear = (year: number) => {
  const now = new Date().getFullYear();
  return year === now || year === now + 1;
};

export const boardRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => {
    const rows = await db
      .select({
        id: schema.mandates.id,
        role: schema.mandates.role,
        year: schema.mandates.year,
        userId: schema.mandates.userId,
        email: schema.authUsers.email,
        name: schema.authUsers.name,
      })
      .from(schema.mandates)
      .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.mandates.userId))
      .where(and(eq(schema.mandates.organizationId, c.var.orgId), eq(schema.mandates.year, c.req.valid("query").year)))
      .orderBy(asc(schema.mandates.role));
    return c.json(rows);
  })

  .post("/", zValidator("json", boardMemberSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { email, role, year } = c.req.valid("json");
    if (!allowedYear(year)) return c.json({ error: "invalid_year" }, 400);

    const result = await db.transaction(async (tx) => {
      // Quem ainda não entrou no sistema ganha o usuário agora; o login por link encontra pelo e-mail.
      let [user] = await tx.select().from(schema.authUsers).where(eq(schema.authUsers.email, email));
      user ??= (await tx.insert(schema.authUsers).values({ id: crypto.randomUUID(), name: email, email }).returning())[0]!;

      const [existing] = await tx
        .select()
        .from(schema.mandates)
        .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.userId, user.id), eq(schema.mandates.year, year)));
      if (existing) return { error: "already_in_board" as const };

      const [created] = await tx.insert(schema.mandates).values({ organizationId: orgId, userId: user.id, role, year }).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "mandate", entityId: created!.id, action: "create", after: { ...created, email } });
      const [org] = await tx.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, orgId));
      return { mandate: created!, orgName: org!.name };
    });
    if ("error" in result) return c.json({ error: result.error }, 409);

    // Falha no e-mail não desfaz a inclusão: a pessoa ainda consegue entrar pelo /login.
    const invite = await sendMail(boardInviteMail(email, result.orgName, roleLabels[role], year)).catch((err) => {
      console.error("[mail] convite não enviado:", err);
      return "failed" as const;
    });
    return c.json({ ...result.mandate, invite }, 201);
  })

  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id } = c.req.valid("param");
    // Evita a sociedade ficar sem ninguém para administrar a diretoria.
    if (id === mandate.id) return c.json({ error: "cannot_remove_self" }, 409);
    const removed = await db.transaction(async (tx) => {
      const [before] = await tx
        .delete(schema.mandates)
        .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.id, id)))
        .returning();
      if (!before) return false;
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "mandate", entityId: id, action: "delete", before });
      return true;
    });
    return removed ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
