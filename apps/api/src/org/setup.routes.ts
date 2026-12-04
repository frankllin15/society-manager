import { schema } from "@sm/db";
import { orgSetupSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { setPassword } from "../platform/auth";
import { db } from "../platform/db";
import { scoped } from "../platform/org-write";
import { noEmailFor, passwordProblem } from "../platform/passwords";

// Criação de sociedade sem login, pelo segredo do link de convite.
const tokenParam = z.object({ token: z.string().min(20).max(100) });

// Convite de criação de sociedade: válido se ainda não foi usado e não venceu.
const openInvite = (token: string) =>
  and(eq(schema.orgSetupInvites.token, token), isNull(schema.orgSetupInvites.usedAt), gt(schema.orgSetupInvites.expiresAt, new Date()));

export const orgSetupRoutes = new Hono()
  .get("/org-setup/:token", zValidator("param", tokenParam), async (c) => {
    const [invite] = await db.select({ id: schema.orgSetupInvites.id }).from(schema.orgSetupInvites).where(openInvite(c.req.valid("param").token));
    return invite ? c.json({ valid: true }) : c.json({ error: "invite_invalid" }, 404);
  })

  // Cria a sociedade, a conta de quem abriu o link (já com a senha escolhida) e o mandato de presidente do ano.
  .post("/org-setup/:token", zValidator("param", tokenParam), zValidator("json", orgSetupSchema), async (c) => {
    const { token } = c.req.valid("param");
    const input = c.req.valid("json");
    const problem = passwordProblem(input.password);
    if (problem) return c.json({ error: "weak_password", message: problem }, 400);

    const result = await db.transaction(async (tx) => {
      // Erros devolvidos como valor não desfazem a transação: tudo o que pode recusar vem antes de gravar.
      const [takenLogin] = await tx.select({ id: schema.authUsers.id }).from(schema.authUsers).where(eq(schema.authUsers.username, input.username));
      if (takenLogin) return { error: "username_taken" as const };
      const email = input.email?.toLowerCase() ?? null;
      if (email) {
        const [takenEmail] = await tx.select({ id: schema.authUsers.id }).from(schema.authUsers).where(sql`lower(${schema.authUsers.email}) = ${email}`);
        if (takenEmail) return { error: "email_taken" as const };
      }
      // Marca o convite como usado antes de criar: dois envios ao mesmo tempo não criam duas sociedades.
      const [invite] = await tx.update(schema.orgSetupInvites).set({ usedAt: new Date() }).where(openInvite(token)).returning();
      if (!invite) return { error: "invite_invalid" as const };

      const [org] = await tx.insert(schema.organizations).values({ name: input.organizationName }).returning();
      const userId = crypto.randomUUID();
      await tx.insert(schema.authUsers).values({ id: userId, name: input.fullName, email: email ?? noEmailFor(input.username), username: input.username, displayUsername: input.username });
      await setPassword(tx, userId, input.password, null);
      const [person] = await tx.insert(schema.people).values({ organizationId: org!.id, fullName: input.fullName, email, userId }).returning();
      const [mandate] = await tx.insert(schema.mandates).values({ organizationId: org!.id, userId, role: "president", year: new Date().getFullYear() }).returning();
      await tx.update(schema.orgSetupInvites).set({ organizationId: org!.id }).where(eq(schema.orgSetupInvites.id, invite.id));
      // A Sociedade nasce nesta transação: o Histórico começa nela, em nome de quem a abriu.
      const { audit } = scoped(tx, { orgId: org!.id, userId });
      await audit({ entity: "person", entityId: person!.id, action: "create", after: person });
      await audit({ entity: "mandate", entityId: mandate!.id, action: "create", after: mandate });
      return { organizationId: org!.id, username: input.username };
    });
    if ("error" in result) return c.json({ error: result.error }, result.error === "invite_invalid" ? 404 : 409);
    return c.json(result, 201);
  });
