import { schema } from "@sm/db";
import type { MandateRole } from "@sm/shared";
import { and, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { db } from "./db";

export type Mandate = typeof schema.mandates.$inferSelect;
export type ResolveUserId = (req: Request) => Promise<string | null>;

export interface TenantEnv {
  Variables: { orgId: string; mandate: Mandate };
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Toda rota em /orgs/:orgId passa por aqui: só entra quem tem mandato na sociedade no ano corrente.
// As rotas devem filtrar as consultas por c.var.orgId, nunca pelo parâmetro da URL.
export function requireMandate(resolveUserId: ResolveUserId) {
  return createMiddleware<TenantEnv>(async (c, next) => {
    const userId = await resolveUserId(c.req.raw);
    if (!userId) return c.json({ error: "unauthenticated" }, 401);

    const orgId = c.req.param("orgId");
    if (!orgId || !uuidPattern.test(orgId)) return c.json({ error: "forbidden" }, 403);

    const [mandate] = await db
      .select()
      .from(schema.mandates)
      .where(
        and(
          eq(schema.mandates.organizationId, orgId),
          eq(schema.mandates.userId, userId),
          eq(schema.mandates.year, new Date().getFullYear()),
        ),
      );
    if (!mandate) return c.json({ error: "forbidden" }, 403);

    c.set("orgId", orgId);
    c.set("mandate", mandate);
    await next();
  });
}

// Restringe a rota a alguns cargos da diretoria. Usar depois de requireMandate.
export function requireRole(...roles: MandateRole[]) {
  return createMiddleware<TenantEnv>(async (c, next) => {
    if (!roles.includes(c.var.mandate.role)) return c.json({ error: "forbidden_role", allowed: roles }, 403);
    await next();
  });
}
