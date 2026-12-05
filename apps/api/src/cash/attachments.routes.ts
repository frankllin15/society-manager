import { zValidator } from "@hono/zod-validator";
import { attachmentLinkSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import { refuse } from "../platform/refusal";
import type { TenantEnv } from "../platform/tenancy";
import { linkAttachment, openAttachment, removeAttachment, uploadAttachment } from "./attachments";

const idParam = z.object({ id: z.uuid() });

export const attachmentRoutes = new Hono<TenantEnv>()
  .post("/", async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    const entryId = typeof body.entryId === "string" ? body.entryId : "";
    if (!(file instanceof File) || !z.uuid().safeParse(entryId).success) throw refuse("invalid_upload", 400);
    return c.json(await uploadAttachment(c.var, entryId, file), 201);
  })

  .post("/link", zValidator("json", attachmentLinkSchema), async (c) =>
    c.json(await linkAttachment(c.var, c.req.valid("json")), 201),
  )

  .get("/:id", zValidator("param", idParam), async (c) => {
    const found = await openAttachment(c.var.orgId, c.req.valid("param").id);
    if (found.kind === "link") return c.redirect(found.url);
    return new Response(found.file.stream(), {
      headers: {
        "Content-Type": found.contentType,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(found.fileName)}`,
        // Arquivo enviado por usuário: nunca interpretar como página nem executar script.
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        "Cache-Control": "private, max-age=3600",
      },
    });
  })

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await removeAttachment(c.var, c.req.valid("param").id);
    return c.json({ ok: true });
  });
