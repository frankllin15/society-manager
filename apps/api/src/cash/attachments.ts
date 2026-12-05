import { schema } from "@sm/db";
import { type AttachmentLinkInput, attachmentMaxBytes, attachmentTypes } from "@sm/shared";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";
import { storageOf, uploadStorage } from "./drive";
import { storageKey } from "./storage";

// Comprovantes dos Lançamentos: arquivo guardado (neste computador ou no Drive) ou link para outro lugar.

// Nome só para exibição e download: tira caminhos e caracteres de controle.
// biome-ignore lint/suspicious/noControlCharactersInRegex: tira caracteres de controle do nome do arquivo.
const safeName = (name: string) => name.replace(/[/\x00-\x1f"]/g, "_").slice(-120) || "comprovante";

async function assertEntry(orgId: string, id: string) {
  const [entry] = await db
    .select({ id: schema.entries.id })
    .from(schema.entries)
    .where(and(eq(schema.entries.organizationId, orgId), eq(schema.entries.id, id), isNull(schema.entries.deletedAt)));
  if (!entry) throw refuse("not_found", 404);
}

const attachmentWhere = (orgId: string, id: string) =>
  and(eq(schema.attachments.organizationId, orgId), eq(schema.attachments.id, id));

export async function uploadAttachment(actor: Actor, entryId: string, file: File) {
  const { orgId } = actor;
  if (!(attachmentTypes as readonly string[]).includes(file.type)) throw refuse("attachment_type", 400);
  if (file.size > attachmentMaxBytes) throw refuse("attachment_too_large", 400);
  await assertEntry(orgId, entryId);

  const id = crypto.randomUUID();
  const fileName = safeName(file.name);
  const storage = await uploadStorage(orgId);
  const ref = await storage.put(storageKey(orgId, id), file, fileName);
  try {
    return await orgWrite(actor, async ({ tx, userId, audit }) => {
      const [row] = await tx
        .insert(schema.attachments)
        .values({
          id,
          organizationId: orgId,
          entryId,
          provider: storage.name,
          ref,
          fileName,
          contentType: file.type,
          size: file.size,
          createdBy: userId,
        })
        .returning();
      await audit({ entity: "attachment", entityId: id, action: "create", after: row });
      return row!;
    });
  } catch (err) {
    // Sem o registro no banco o arquivo ficaria órfão.
    await storage.delete(ref);
    throw err;
  }
}

export async function linkAttachment(actor: Actor, { entryId, url, fileName }: AttachmentLinkInput) {
  await assertEntry(actor.orgId, entryId);
  return orgWrite(actor, async ({ tx, orgId, userId, audit }) => {
    const [row] = await tx
      .insert(schema.attachments)
      .values({ organizationId: orgId, entryId, provider: "link", ref: url, fileName, createdBy: userId })
      .returning();
    await audit({ entity: "attachment", entityId: row!.id, action: "create", after: row });
    return row!;
  });
}

/** O comprovante para abrir: o link guardado, ou o arquivo com o tipo e o nome. */
export async function openAttachment(orgId: string, id: string) {
  const [row] = await db.select().from(schema.attachments).where(attachmentWhere(orgId, id));
  if (!row) throw refuse("not_found", 404);
  if (row.provider === "link") return { kind: "link", url: row.ref } as const;
  const file = await (await storageOf(orgId, row.provider)).get(row.ref);
  if (!file) throw refuse("not_found", 404);
  return {
    kind: "file",
    file,
    contentType: row.contentType ?? "application/octet-stream",
    fileName: row.fileName,
  } as const;
}

export async function removeAttachment(actor: Actor, id: string) {
  const removed = await orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [before] = await tx.delete(schema.attachments).where(attachmentWhere(orgId, id)).returning();
    if (!before) throw refuse("not_found", 404);
    await audit({ entity: "attachment", entityId: before.id, action: "delete", before });
    return before;
  });
  // Partes de um lançamento dividido compartilham o arquivo: só apaga quando ninguém mais usa.
  if (removed.provider !== "link") {
    const [stillUsed] = await db
      .select({ id: schema.attachments.id })
      .from(schema.attachments)
      .where(eq(schema.attachments.ref, removed.ref))
      .limit(1);
    // O registro já saiu: se o Drive falhar agora, sobra só um arquivo solto na pasta, sem erro para quem removeu.
    if (!stillUsed)
      await storageOf(actor.orgId, removed.provider)
        .then((s) => s.delete(removed.ref))
        .catch((err) => console.error("[attachments] arquivo não apagado", removed.ref, err));
  }
}
