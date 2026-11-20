import { schema } from "@sm/db";
import { attachmentLinkSchema, attachmentMaxBytes, attachmentTypes } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import { storageOf, uploadStorage } from "../drive";
import { storageKey } from "../storage";
import type { TenantEnv } from "../tenancy";

const idParam = z.object({ id: z.uuid() });
// Nome só para exibição e download: tira caminhos e caracteres de controle.
const safeName = (name: string) => name.replace(/[\/\x00-\x1f"]/g, "_").slice(-120) || "comprovante";

async function transactionOf(orgId: string, id: string) {
  const [tx] = await db
    .select({ id: schema.transactions.id })
    .from(schema.transactions)
    .where(and(eq(schema.transactions.organizationId, orgId), eq(schema.transactions.id, id), isNull(schema.transactions.deletedAt)));
  return tx;
}

const attachmentWhere = (orgId: string, id: string) =>
  and(eq(schema.attachments.organizationId, orgId), eq(schema.attachments.id, id));

export const attachmentRoutes = new Hono<TenantEnv>()
  .post("/", async (c) => {
    const { orgId, mandate } = c.var;
    const body = await c.req.parseBody();
    const file = body.file;
    const transactionId = typeof body.transactionId === "string" ? body.transactionId : "";
    if (!(file instanceof File) || !z.uuid().safeParse(transactionId).success) return c.json({ error: "invalid_upload" }, 400);
    if (!(attachmentTypes as readonly string[]).includes(file.type)) return c.json({ error: "attachment_type" }, 400);
    if (file.size > attachmentMaxBytes) return c.json({ error: "attachment_too_large" }, 400);
    if (!(await transactionOf(orgId, transactionId))) return c.json({ error: "not_found" }, 404);

    const id = crypto.randomUUID();
    const fileName = safeName(file.name);
    const storage = await uploadStorage(orgId);
    const ref = await storage.put(storageKey(orgId, id), file, fileName);
    try {
      const row = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(schema.attachments)
          .values({ id, organizationId: orgId, transactionId, provider: storage.name, ref, fileName, contentType: file.type, size: file.size, createdBy: mandate.userId })
          .returning();
        await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "attachment", entityId: id, action: "create", after: row });
        return row!;
      });
      return c.json(row, 201);
    } catch (err) {
      // Sem o registro no banco o arquivo ficaria órfão.
      await storage.delete(ref);
      throw err;
    }
  })

  .post("/link", zValidator("json", attachmentLinkSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { transactionId, url, fileName } = c.req.valid("json");
    if (!(await transactionOf(orgId, transactionId))) return c.json({ error: "not_found" }, 404);
    const row = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(schema.attachments)
        .values({ organizationId: orgId, transactionId, provider: "link", ref: url, fileName, createdBy: mandate.userId })
        .returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "attachment", entityId: row!.id, action: "create", after: row });
      return row!;
    });
    return c.json(row, 201);
  })

  .get("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db.select().from(schema.attachments).where(attachmentWhere(c.var.orgId, c.req.valid("param").id));
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.provider === "link") return c.redirect(row.ref);
    const file = await (await storageOf(c.var.orgId, row.provider)).get(row.ref);
    if (!file) return c.json({ error: "not_found" }, 404);
    return new Response(file.stream(), {
      headers: {
        "Content-Type": row.contentType ?? "application/octet-stream",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
        // Arquivo enviado por usuário: nunca interpretar como página nem executar script.
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        "Cache-Control": "private, max-age=3600",
      },
    });
  })

  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const where = attachmentWhere(orgId, c.req.valid("param").id);
    const removed = await db.transaction(async (tx) => {
      const [before] = await tx.delete(schema.attachments).where(where).returning();
      if (!before) return null;
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "attachment", entityId: before.id, action: "delete", before });
      return before;
    });
    if (!removed) return c.json({ error: "not_found" }, 404);
    // Partes de um lançamento dividido compartilham o arquivo: só apaga quando ninguém mais usa.
    if (removed.provider !== "link") {
      const [stillUsed] = await db.select({ id: schema.attachments.id }).from(schema.attachments).where(eq(schema.attachments.ref, removed.ref)).limit(1);
      // O registro já saiu: se o Drive falhar agora, sobra só um arquivo solto na pasta, sem erro para quem removeu.
      if (!stillUsed) await storageOf(orgId, removed.provider).then((s) => s.delete(removed.ref)).catch((err) => console.error("[attachments] arquivo não apagado", removed.ref, err));
    }
    return c.json({ ok: true });
  });
