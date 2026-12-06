import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { aciRoutes } from "./aci/aci.routes";
import { activityRoutes } from "./activities/activities.routes";
import { boardRoutes } from "./board/board.routes";
import { accountRoutes } from "./cash/accounts.routes";
import { attachmentRoutes } from "./cash/attachments.routes";
import { closingRoutes } from "./cash/closings.routes";
import { customCategoryRoutes } from "./cash/custom-categories.routes";
import { driveCallbackRoutes, driveRoutes } from "./cash/drive.routes";
import { entryRoutes } from "./cash/entries.routes";
import { electionRoutes } from "./elections/mesa.routes";
import { votingRoutes } from "./elections/voting.routes";
import { monthlyFeeRoutes } from "./fees/fees.routes";
import { grantRoutes } from "./grants/grants.routes";
import { historyRoutes } from "./org/history.routes";
import { dashboardRoutes } from "./org/home.routes";
import { orgSetupRoutes } from "./org/setup.routes";
import { socialYearRoutes } from "./org/year.routes";
import { accessRoutes } from "./people/access.routes";
import { meRoutes } from "./people/me.routes";
import { memberRoutes } from "./people/member.routes";
import { peopleRoutes } from "./people/people.routes";
import { publicFormRoutes } from "./people/public-form.routes";
import { registrationRoutes } from "./people/registrations.routes";
import { auth } from "./platform/auth";
import { db } from "./platform/db";
import { refuse } from "./platform/refusal";
import { type ResolveUserId, requireMandate, type TenantEnv } from "./platform/tenancy";
import { reportRoutes } from "./report/report.routes";

// Quem entrou com senha provisória só pode criar a própria senha: as demais rotas respondem 403 até lá.
const sessionUserId: ResolveUserId = async (req) => {
  const session = await auth.api.getSession({ headers: req.headers });
  if (session?.user.mustChangePassword) {
    throw refuse("password_change_required", 403);
  }
  return session?.user.id ?? null;
};

// resolveUserId é injetável para os testes não precisarem passar pelo fluxo de login.
export function createApp(resolveUserId: ResolveUserId = sessionUserId) {
  const orgs = new Hono<TenantEnv>()
    .use(requireMandate(resolveUserId))
    .get("/", (c) => c.json({ organizationId: c.var.orgId, role: c.var.mandate.role, year: c.var.mandate.year }))
    .route("/accounts", accountRoutes)
    .route("/custom-categories", customCategoryRoutes)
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
    .route("/people", accessRoutes)
    .route("/registrations", registrationRoutes)
    .route("/reports", reportRoutes)
    .route("/entries", entryRoutes)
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
    .route("/me", meRoutes(resolveUserId))
    .route("/drive", driveCallbackRoutes(resolveUserId))
    .route("/me/member", memberRoutes(resolveUserId))
    .route("/public/voting", votingRoutes)
    .route("/public", orgSetupRoutes)
    .route("/public", publicFormRoutes)
    .route("/orgs/:orgId", orgs);
}

export const app = createApp();

// Tipo exportado para o cliente tipado (hc) do front.
export type AppType = typeof app;
