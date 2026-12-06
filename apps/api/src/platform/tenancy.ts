import { schema } from "@sm/db";
import { thisYear } from "@sm/shared";
import { and, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { db } from "./db";
import { refuse } from "./refusal";

// O mandato que dá acesso: sempre de uma conta (userId).
export type Mandate = typeof schema.mandates.$inferSelect & { userId: string };
export type ResolveUserId = (req: Request) => Promise<string | null>;

export interface TenantEnv {
  Variables: { orgId: string; mandate: Mandate };
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O mandato do usuário na Sociedade no ano corrente: quem tem um administra a Sociedade. */
export async function currentMandate(orgId: string, userId: string): Promise<Mandate | undefined> {
  const [mandate] = await db
    .select()
    .from(schema.mandates)
    .where(
      and(
        eq(schema.mandates.organizationId, orgId),
        eq(schema.mandates.userId, userId),
        eq(schema.mandates.year, thisYear()),
      ),
    );
  return mandate as Mandate | undefined;
}

// Toda rota em /orgs/:orgId passa por aqui: só entra quem tem mandato na sociedade no ano corrente.
// As rotas devem filtrar as consultas por c.var.orgId, nunca pelo parâmetro da URL.
export function requireMandate(resolveUserId: ResolveUserId) {
  return createMiddleware<TenantEnv>(async (c, next) => {
    const userId = await resolveUserId(c.req.raw);
    if (!userId) throw refuse("unauthenticated", 401);

    const orgId = c.req.param("orgId");
    if (!orgId || !uuidPattern.test(orgId)) throw refuse("forbidden", 403);

    const mandate = await currentMandate(orgId, userId);
    if (!mandate) throw refuse("forbidden", 403);

    c.set("orgId", orgId);
    c.set("mandate", mandate);
    await next();
  });
}
