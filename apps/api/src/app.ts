import { schema } from "@sm/db";
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { auth } from "./auth";
import { db } from "./db";
import { accountRoutes } from "./routes/accounts";
import { activityRoutes } from "./routes/activities";
import { aciRoutes } from "./routes/aci";
import { attachmentRoutes } from "./routes/attachments";
import { boardRoutes } from "./routes/board";
import { closingRoutes } from "./routes/closings";
import { dashboardRoutes } from "./routes/dashboard";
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
import { requireMandate, type ResolveUserId, type TenantEnv } from "./tenancy";

const sessionUserId: ResolveUserId = async (req) =>
  (await auth.api.getSession({ headers: req.headers }))?.user.id ?? null;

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
    .route("/me/member", memberRoutes(resolveUserId))
    .route("/public", publicRoutes)
    .route("/orgs/:orgId", orgs);
}

export const app = createApp();

// Tipo exportado para o cliente tipado (hc) do front.
export type AppType = typeof app;
