import { schema } from "@sm/db";
import { zValidator } from "@hono/zod-validator";
import { and, eq, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { auth, setPassword } from "./auth";
import { db } from "./db";
import { passwordProblem } from "./passwords";
import { accountRoutes } from "./routes/accounts";
import { activityRoutes } from "./routes/activities";
import { aciRoutes } from "./routes/aci";
import { attachmentRoutes } from "./routes/attachments";
import { boardRoutes } from "./routes/board";
import { closingRoutes } from "./routes/closings";
import { dashboardRoutes } from "./routes/dashboard";
import { driveCallbackRoutes, driveRoutes } from "./routes/drive";
import { electionRoutes } from "./routes/elections";
import { grantRoutes } from "./routes/grants";
import { memberRoutes } from "./routes/member";
import { historyRoutes } from "./routes/history";
import { monthlyFeeRoutes } from "./routes/monthly-fees";
import { peopleRoutes } from "./routes/people";
import { publicRoutes } from "./routes/public";
import { registrationRoutes } from "./routes/registrations";
import { reportRoutes } from "./routes/reports";
import { socialYearRoutes } from "./routes/social-years";
import { transactionRoutes } from "./routes/transactions";
import { votingRoutes } from "./routes/voting";
import { requireMandate, type ResolveUserId, type TenantEnv } from "./tenancy";

// Quem entrou com senha provisória só pode criar a própria senha: as demais rotas respondem 403 até lá.
const sessionUserId: ResolveUserId = async (req) => {
  const session = await auth.api.getSession({ headers: req.headers });
  if (session?.user.mustChangePassword) {
    throw new HTTPException(403, { res: Response.json({ error: "password_change_required" }, { status: 403 }) });
  }
  return session?.user.id ?? null;
};

// Depois de entrar pelo link no e-mail, há este tempo para criar a senha nova sem informar a anterior.
const linkResetMinutes = 30;
type AppSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
const skipsCurrentPassword = (s: AppSession) =>
  s.user.mustChangePassword || (s.session.signedInWithLink && Date.now() - new Date(s.session.createdAt).getTime() < linkResetMinutes * 60_000);

const passwordChange = z.object({ currentPassword: z.string().max(200).optional(), newPassword: z.string().max(200) });

// resolveUserId é injetável para os testes não precisarem passar pelo fluxo de login.
export function createApp(resolveUserId: ResolveUserId = sessionUserId) {
  const orgs = new Hono<TenantEnv>()
    .use(requireMandate(resolveUserId))
    .get("/", (c) => c.json({ organizationId: c.var.orgId, role: c.var.mandate.role, year: c.var.mandate.year }))
    .route("/accounts", accountRoutes)
    .route("/activities", activityRoutes)
    .route("/aci", aciRoutes)
    .route("/attachments", attachmentRoutes)
    .route("/board", boardRoutes)
    .route("/closings", closingRoutes)
    .route("/dashboard", dashboardRoutes)
    .route("/drive", driveRoutes)
    .route("/elections", electionRoutes)
    .route("/grants", grantRoutes)
    .route("/history", historyRoutes)
    .route("/people", peopleRoutes)
    .route("/registrations", registrationRoutes)
    .route("/reports", reportRoutes)
    .route("/transactions", transactionRoutes)
    .route("/monthly-fees", monthlyFeeRoutes)
    .route("/social-years", socialYearRoutes);

  return new Hono()
    .basePath("/api")
    .on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw))
    .get("/health", async (c) => {
      try {
        await db.execute(sql`select 1`);
        return c.json({ status: "ok" as const, database: "up" as const });
      } catch {
        return c.json({ status: "degraded" as const, database: "down" as const }, 503);
      }
    })
    .get("/me/mandates", async (c) => {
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
    .get("/me/password", async (c) => {
      const session = await auth.api.getSession({ headers: c.req.raw.headers });
      if (!session) return c.json({ error: "unauthenticated" }, 401);
      const [credential] = await db
        .select({ password: schema.authAccounts.password })
        .from(schema.authAccounts)
        .where(and(eq(schema.authAccounts.userId, session.user.id), eq(schema.authAccounts.providerId, "credential")));
      return c.json({ hasPassword: !!credential?.password, needsCurrent: !!credential?.password && !skipsCurrentPassword(session) });
    })
    // Criar a senha (primeiro acesso, sem pedir a provisória de novo) ou trocar (pede a senha atual).
    .post("/me/password", zValidator("json", passwordChange), async (c) => {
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
    })
    .route("/drive", driveCallbackRoutes(resolveUserId))
    .route("/me/member", memberRoutes(resolveUserId))
    .route("/public/voting", votingRoutes)
    .route("/public", publicRoutes)
    .route("/orgs/:orgId", orgs);
}

export const app = createApp();

// Tipo exportado para o cliente tipado (hc) do front.
export type AppType = typeof app;
