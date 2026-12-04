import { schema } from "@sm/db";
import { zValidator } from "@hono/zod-validator";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { orgWrite } from "../platform/org-write";
import { db } from "../platform/db";
import { connectDrive, driveAuthUrl, driveConfigured, driveRedirectUri, encryptToken, forgetAccessToken, readState, signState } from "./drive";
import type { ResolveUserId, TenantEnv } from "../platform/tenancy";

const connectionWhere = (orgId: string) => eq(schema.driveConnections.organizationId, orgId);
// O histórico nunca guarda o token nem o id da pasta.
const shown = (row: { accountEmail: string | null; uploadToDrive: boolean }) => ({ accountEmail: row.accountEmail, uploadToDrive: row.uploadToDrive });

/** Onde a sociedade guarda os comprovantes: este computador ou o Google Drive. */
export const driveRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => {
    const [row] = await db.select().from(schema.driveConnections).where(connectionWhere(c.var.orgId));
    return c.json({
      configured: driveConfigured(),
      redirectUri: driveRedirectUri(),
      connection: row ? { accountEmail: row.accountEmail, uploadToDrive: row.uploadToDrive, connectedAt: row.updatedAt } : null,
    });
  })

  // Link comum (não fetch): o navegador segue para a tela de permissão do Google.
  .get("/connect", (c) => {
    if (!driveConfigured()) return c.json({ error: "drive_not_configured" }, 400);
    return c.redirect(driveAuthUrl(signState(c.var.orgId, c.var.mandate.userId)));
  })

  .patch("/", zValidator("json", z.object({ uploadToDrive: z.boolean() })), async (c) => {
    const { orgId } = c.var;
    const { uploadToDrive } = c.req.valid("json");
    const updated = await orgWrite(c.var, async ({ tx, audit }) => {
      const [before] = await tx.select().from(schema.driveConnections).where(connectionWhere(orgId));
      if (!before) return null;
      const [after] = await tx.update(schema.driveConnections).set({ uploadToDrive, updatedAt: new Date() }).where(connectionWhere(orgId)).returning();
      await audit({ entity: "drive_connection", entityId: orgId, action: "update", before: shown(before), after: shown(after!) });
      return after!;
    });
    if (!updated) return c.json({ error: "not_found" }, 404);
    return c.json(shown(updated));
  });

/** Retorno do Google (fora de /orgs/:orgId: o endereço cadastrado no Google é um só). */
export function driveCallbackRoutes(resolveUserId: ResolveUserId) {
  const back = (orgId: string, result: string) => `${process.env.WEB_URL ?? "http://localhost:5173"}/sociedades/${orgId}/contas?drive=${result}`;

  return new Hono().get("/callback", async (c) => {
    const state = readState(c.req.query("state") ?? "");
    const userId = await resolveUserId(c.req.raw);
    // Mesmo usuário que pediu e ainda na diretoria deste ano: o state não serve para outra pessoa nem outra sociedade.
    if (!state || state.userId !== userId) return c.json({ error: "forbidden" }, 403);
    const [org] = await db
      .select({ name: schema.organizations.name })
      .from(schema.mandates)
      .innerJoin(schema.organizations, eq(schema.organizations.id, schema.mandates.organizationId))
      .where(and(eq(schema.mandates.organizationId, state.orgId), eq(schema.mandates.userId, userId), eq(schema.mandates.year, new Date().getFullYear())));
    if (!org) return c.json({ error: "forbidden" }, 403);

    const code = c.req.query("code");
    if (!code) return c.redirect(back(state.orgId, "cancelado"));
    let connected: Awaited<ReturnType<typeof connectDrive>>;
    try {
      connected = await connectDrive(code, `Comprovantes - ${org.name}`);
    } catch (err) {
      console.error("[drive] falha ao conectar", err);
      return c.redirect(back(state.orgId, "erro"));
    }

    // Volta do Google: fora do /orgs, quem escreve vem do state assinado.
    await orgWrite({ orgId: state.orgId, mandate: { userId } }, async ({ tx, audit }) => {
      const [before] = await tx.select().from(schema.driveConnections).where(connectionWhere(state.orgId));
      const values = { ...connected, refreshToken: encryptToken(connected.refreshToken), uploadToDrive: true, connectedBy: userId, updatedAt: new Date() };
      const [after] = await tx
        .insert(schema.driveConnections)
        .values({ organizationId: state.orgId, ...values })
        .onConflictDoUpdate({ target: schema.driveConnections.organizationId, set: values })
        .returning();
      await audit({
        entity: "drive_connection",
        entityId: state.orgId,
        action: before ? "update" : "create",
        before: before ? shown(before) : undefined,
        after: shown(after!),
      });
    });
    forgetAccessToken(state.orgId);
    return c.redirect(back(state.orgId, "conectado"));
  });
}
