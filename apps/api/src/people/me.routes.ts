import { schema } from "@sm/db";
import { zValidator } from "@hono/zod-validator";
import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { auth, setPassword } from "../platform/auth";
import { db } from "../platform/db";
import { passwordProblem } from "../platform/passwords";
import type { ResolveUserId } from "../platform/tenancy";

// Depois de entrar pelo link no e-mail, há este tempo para criar a senha nova sem informar a anterior.
const linkResetMinutes = 30;
type AppSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
const skipsCurrentPassword = (s: AppSession) =>
  s.user.mustChangePassword || (s.session.signedInWithLink && Date.now() - new Date(s.session.createdAt).getTime() < linkResetMinutes * 60_000);

const passwordChange = z.object({ currentPassword: z.string().max(200).optional(), newPassword: z.string().max(200) });

// A conta de quem entrou: em quais sociedades tem mandato e a própria senha.
export function meRoutes(resolveUserId: ResolveUserId) {
  return new Hono()
    .get("/mandates", async (c) => {
      const userId = await resolveUserId(c.req.raw);
      if (!userId) return c.json({ error: "unauthenticated" }, 401);
      const rows = await db
        .select({
          organizationId: schema.organizations.id,
          organizationName: schema.organizations.name,
          role: schema.mandates.role,
          year: schema.mandates.year,
        })
        .from(schema.mandates)
        .innerJoin(schema.organizations, eq(schema.organizations.id, schema.mandates.organizationId))
        .where(eq(schema.mandates.userId, userId));
      return c.json(rows);
    })
    // Se a conta já tem senha: quem só entrou pelo link no e-mail cria a primeira sem informar a "senha atual".
    .get("/password", async (c) => {
      const session = await auth.api.getSession({ headers: c.req.raw.headers });
      if (!session) return c.json({ error: "unauthenticated" }, 401);
      const [credential] = await db
        .select({ password: schema.authAccounts.password })
        .from(schema.authAccounts)
        .where(and(eq(schema.authAccounts.userId, session.user.id), eq(schema.authAccounts.providerId, "credential")));
      return c.json({ hasPassword: !!credential?.password, needsCurrent: !!credential?.password && !skipsCurrentPassword(session) });
    })
    // Criar a senha (primeiro acesso, sem pedir a provisória de novo) ou trocar (pede a senha atual).
    .post("/password", zValidator("json", passwordChange), async (c) => {
      const session = await auth.api.getSession({ headers: c.req.raw.headers });
      if (!session) return c.json({ error: "unauthenticated" }, 401);
      const { currentPassword, newPassword } = c.req.valid("json");
      const problem = passwordProblem(newPassword);
      if (problem) return c.json({ error: "weak_password", message: problem }, 400);

      const userId = session.user.id;
      const [credential] = await db
        .select({ password: schema.authAccounts.password })
        .from(schema.authAccounts)
        .where(and(eq(schema.authAccounts.userId, userId), eq(schema.authAccounts.providerId, "credential")));
      const { password } = await auth.$context;
      // Sem senha ainda, ou acabou de entrar pelo link no e-mail (esqueci a senha): não há o que confirmar.
      if (credential?.password && !skipsCurrentPassword(session)) {
        if (!currentPassword || !(await password.verify({ hash: credential.password, password: currentPassword }))) {
          return c.json({ error: "wrong_password" }, 400);
        }
      }
      if (credential?.password && (await password.verify({ hash: credential.password, password: newPassword }))) {
        return c.json({ error: "same_password" }, 400);
      }
      await setPassword(db, userId, newPassword, null);
      // Outros aparelhos saem: quem soubesse a senha antiga não continua dentro.
      await db.delete(schema.authSessions).where(and(eq(schema.authSessions.userId, userId), ne(schema.authSessions.id, session.session.id)));
      return c.json({ ok: true });
    });
}
