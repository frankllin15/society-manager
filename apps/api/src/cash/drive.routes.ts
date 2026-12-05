import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { refuse } from "../platform/refusal";
import type { ResolveUserId, TenantEnv } from "../platform/tenancy";
import {
  driveAuthUrl,
  driveConfigured,
  driveStatus,
  finishDriveConnection,
  setUploadToDrive,
  signState,
} from "./drive";

/** Onde a sociedade guarda os comprovantes: este computador ou o Google Drive. */
export const driveRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => c.json(await driveStatus(c.var.orgId)))

  // Link comum (não fetch): o navegador segue para a tela de permissão do Google.
  .get("/connect", (c) => {
    if (!driveConfigured()) throw refuse("drive_not_configured", 400);
    return c.redirect(driveAuthUrl(signState(c.var.orgId, c.var.mandate.userId)));
  })

  .patch("/", zValidator("json", z.object({ uploadToDrive: z.boolean() })), async (c) =>
    c.json(await setUploadToDrive(c.var, c.req.valid("json").uploadToDrive)),
  );

/** Retorno do Google (fora de /orgs/:orgId: o endereço cadastrado no Google é um só). */
export function driveCallbackRoutes(resolveUserId: ResolveUserId) {
  return new Hono().get("/callback", async (c) => {
    const { orgId, result } = await finishDriveConnection(
      c.req.query("state") ?? "",
      await resolveUserId(c.req.raw),
      c.req.query("code"),
    );
    return c.redirect(`${process.env.WEB_URL ?? "http://localhost:5173"}/sociedades/${orgId}/contas?drive=${result}`);
  });
}
