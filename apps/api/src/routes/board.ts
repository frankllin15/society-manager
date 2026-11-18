import { schema } from "@sm/db";
import { boardMemberSchema, mandateRoles, roleLabels, type MandateRole } from "@sm/shared";
import type { Tx } from "../elections";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import { isNoEmail } from "../passwords";
import { boardInviteMail, sendMail } from "../mailer";
import type { TenantEnv } from "../tenancy";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const idParam = z.object({ id: z.uuid() });

// Diretoria do ano atual ou a eleita para o próximo (a eleição acontece em outubro).
export const allowedYear = (year: number) => {
  const now = new Date().getFullYear();
  return year === now || year === now + 1;
};

// Inclui o mandato com registro no histórico. Usado aqui e ao lançar os eleitos de uma eleição.
export async function addMandate(
  tx: Tx,
  input: { orgId: string; byUserId: string; user: { id: string; email: string }; role: MandateRole; year: number },
) {
  const { orgId, user, role, year } = input;
  const [existing] = await tx
    .select()
    .from(schema.mandates)
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.userId, user.id), eq(schema.mandates.year, year)));
  if (existing) return { error: "already_in_board" as const };
  const [created] = await tx.insert(schema.mandates).values({ organizationId: orgId, userId: user.id, role, year }).returning();
  await audit(tx, { organizationId: orgId, userId: input.byUserId, entity: "mandate", entityId: created!.id, action: "create", after: { ...created, email: user.email } });
  return created!;
}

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
        username: schema.authUsers.username,
        // Nome do cadastro da sociedade, quando a conta está ligada a uma pessoa.
        personName: schema.people.fullName,
      })
      .from(schema.mandates)
      .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.mandates.userId))
      .leftJoin(schema.people, and(eq(schema.people.userId, schema.mandates.userId), eq(schema.people.organizationId, schema.mandates.organizationId)))
      .where(and(eq(schema.mandates.organizationId, c.var.orgId), eq(schema.mandates.year, c.req.valid("query").year)))
      .orderBy(asc(schema.mandates.role));
    return c.json(rows.map((r) => ({ ...r, email: isNoEmail(r.email) ? null : r.email })));
  })

  .post("/", zValidator("json", boardMemberSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { personId, email, role, year } = c.req.valid("json");
    if (!allowedYear(year)) return c.json({ error: "invalid_year" }, 400);

    const result = await db.transaction(async (tx) => {
      let user: typeof schema.authUsers.$inferSelect | undefined;
      if (personId) {
        // Pessoa do cadastro: precisa ter o acesso gerado na ficha dela.
        const [person] = await tx.select().from(schema.people).where(and(eq(schema.people.organizationId, orgId), eq(schema.people.id, personId)));
        if (!person) return { error: "not_found" as const };
        if (!person.userId) return { error: "person_without_access" as const };
        [user] = await tx.select().from(schema.authUsers).where(eq(schema.authUsers.id, person.userId));
      } else {
        // Quem ainda não entrou no sistema ganha o usuário agora; o login por link encontra pelo e-mail.
        [user] = await tx.select().from(schema.authUsers).where(eq(schema.authUsers.email, email!));
        user ??= (await tx.insert(schema.authUsers).values({ id: crypto.randomUUID(), name: email!, email: email! }).returning())[0]!;
      }
      if (!user) return { error: "not_found" as const };

      const created = await addMandate(tx, { orgId, byUserId: mandate.userId, user, role, year });
      if ("error" in created) return created;
      const [org] = await tx.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, orgId));
      return { mandate: created, orgName: org!.name };
    });
    if ("error" in result) return c.json({ error: result.error }, result.error === "not_found" ? 404 : 409);
    // Pela pessoa do cadastro, ela já tem login e senha: não há convite por e-mail.
    if (!email) return c.json({ ...result.mandate, invite: "none" as const }, 201);

    // Falha no e-mail não desfaz a inclusão: a pessoa ainda consegue entrar pelo /entrar.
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
  })

  // Trocar o cargo: qualquer membro da diretoria pode, inclusive o próprio (o cargo não muda o que cada um pode fazer).
  .patch("/:id", zValidator("param", idParam), zValidator("json", z.object({ role: z.enum(mandateRoles) })), async (c) => {
    const { orgId, mandate } = c.var;
    const { id } = c.req.valid("param");
    const { role } = c.req.valid("json");
    const result = await db.transaction(async (tx) => {
      const where = and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.id, id));
      const [before] = await tx.select().from(schema.mandates).where(where);
      if (!before) return { error: "not_found" as const };
      // Como incluir e remover: só a diretoria do ano atual e a eleita; as anteriores ficam para consulta.
      if (!allowedYear(before.year)) return { error: "invalid_year" as const };
      const [after] = await tx.update(schema.mandates).set({ role }).where(where).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "mandate", entityId: id, action: "update", before, after });
      return { mandate: after! };
    });
    if ("error" in result) return c.json({ error: result.error }, result.error === "not_found" ? 404 : 400);
    return c.json(result.mandate);
  });
