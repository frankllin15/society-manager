import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { schema } from "@sm/db";
import { eq } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";
import { currentMandate } from "../platform/tenancy";
import { type StorageProvider, storage } from "./storage";

// Comprovantes no Google Drive da sociedade. Escopo drive.file: o sistema só enxerga os arquivos que ele mesmo criou.
// Só APIs do Node aqui, como em storage.ts (o front checa os tipos da API).

const tokenUrl = "https://oauth2.googleapis.com/token";
const filesUrl = "https://www.googleapis.com/drive/v3/files";
const uploadUrl = "https://www.googleapis.com/upload/drive/v3/files";

export const driveConfigured = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
const webUrl = () => process.env.WEB_URL ?? "http://localhost:5173";
// O front repassa /api para a API (proxy do Vite e nginx da instância): o Google volta pelo endereço do front.
export const driveRedirectUri = () => `${webUrl()}/api/drive/callback`;

const secret = () => {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET não definido");
  return s;
};
// Chave própria, derivada do segredo do login: vazar o banco sozinho não entrega o acesso ao Drive.
const tokenKey = () => createHash("sha256").update(`drive-token:${secret()}`).digest();

export function encryptToken(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decryptToken(sealed: string) {
  const raw = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", tokenKey(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

// O "state" do OAuth leva sociedade e usuário assinados: o retorno do Google não tem como trocar de sociedade.
type State = { orgId: string; userId: string; exp: number };
const sign = (payload: string) => createHmac("sha256", `drive-state:${secret()}`).update(payload).digest("base64url");

export function signState(orgId: string, userId: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ orgId, userId, exp: now + 10 * 60_000 } satisfies State)).toString(
    "base64url",
  );
  return `${payload}.${sign(payload)}`;
}

export function readState(state: string, now = Date.now()): State | null {
  const [payload, mac] = state.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as State;
  return parsed.exp > now ? parsed : null;
}

export function driveAuthUrl(state: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: driveRedirectUri(),
    response_type: "code",
    scope: "openid email https://www.googleapis.com/auth/drive.file",
    // offline + consent: o Google só entrega o refresh token assim, inclusive ao reconectar.
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

const unavailable = () => refuse("drive_unavailable", 502);

async function google(url: string, init: RequestInit) {
  const res = await fetch(url, init);
  if (!res.ok && res.status !== 404) {
    console.error(
      `[drive] ${init.method ?? "GET"} ${url.split("?")[0]}: ${res.status} ${await res.text().catch(() => "")}`,
    );
    throw unavailable();
  }
  return res;
}

const tokenRequest = (body: Record<string, string>) =>
  google(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      ...body,
    }),
  }).then(
    (r) => r.json() as Promise<{ access_token: string; expires_in: number; refresh_token?: string; id_token?: string }>,
  );

/** Troca o código do retorno do Google por tokens e cria a pasta dos comprovantes. */
export async function connectDrive(code: string, folderName: string) {
  const tokens = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: driveRedirectUri() });
  if (!tokens.refresh_token) throw unavailable();
  const auth = { authorization: `Bearer ${tokens.access_token}` };
  const folder = (await (
    await google(`${filesUrl}?fields=id`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ name: folderName, mimeType: "application/vnd.google-apps.folder" }),
    })
  ).json()) as { id: string };
  // O id_token veio direto do Google nesta resposta: só o e-mail, para mostrar qual conta está ligada.
  const email = tokens.id_token
    ? (JSON.parse(Buffer.from(tokens.id_token.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string })
        .email
    : undefined;
  return { refreshToken: tokens.refresh_token, folderId: folder.id, accountEmail: email ?? null };
}

// Token de acesso dura cerca de 1 hora: guarda na memória para não pedir um a cada arquivo.
const accessTokens = new Map<string, { token: string; until: number }>();
export const forgetAccessToken = (orgId: string) => accessTokens.delete(orgId);

async function accessToken(orgId: string, sealedRefreshToken: string) {
  const cached = accessTokens.get(orgId);
  if (cached && cached.until > Date.now()) return cached.token;
  const tokens = await tokenRequest({ refresh_token: decryptToken(sealedRefreshToken), grant_type: "refresh_token" });
  accessTokens.set(orgId, { token: tokens.access_token, until: Date.now() + (tokens.expires_in - 60) * 1000 });
  return tokens.access_token;
}

type Connection = typeof schema.driveConnections.$inferSelect;

/** Pasta da sociedade no Drive. A referência guardada no comprovante é o id do arquivo no Drive. */
export function driveStorage(connection: Connection): StorageProvider {
  const auth = async () => ({
    authorization: `Bearer ${await accessToken(connection.organizationId, connection.refreshToken)}`,
  });
  return {
    name: "drive",
    async put(_key, data, fileName) {
      const form = new FormData();
      form.set(
        "metadata",
        new Blob([JSON.stringify({ name: fileName ?? _key, parents: [connection.folderId] })], {
          type: "application/json",
        }),
      );
      form.set("file", data);
      const res = await google(`${uploadUrl}?uploadType=multipart&fields=id`, {
        method: "POST",
        headers: await auth(),
        body: form,
      });
      if (res.status === 404) throw unavailable(); // pasta apagada no Drive
      return ((await res.json()) as { id: string }).id;
    },
    async get(ref) {
      const res = await google(`${filesUrl}/${encodeURIComponent(ref)}?alt=media`, { headers: await auth() });
      return res.status === 404 ? null : res.blob();
    },
    async delete(ref) {
      await google(`${filesUrl}/${encodeURIComponent(ref)}`, { method: "DELETE", headers: await auth() });
    },
  };
}

const connectionOf = async (orgId: string) =>
  (await db.select().from(schema.driveConnections).where(eq(schema.driveConnections.organizationId, orgId)))[0];

/** Onde vão os comprovantes novos da sociedade. */
export async function uploadStorage(orgId: string) {
  const connection = await connectionOf(orgId);
  return connection?.uploadToDrive && driveConfigured() ? driveStorage(connection) : storage;
}

/** Onde está um comprovante já enviado: no provedor em que foi gravado, mesmo que a sociedade tenha trocado depois. */
export async function storageOf(orgId: string, provider: string) {
  if (provider !== "drive") return storage;
  const connection = await connectionOf(orgId);
  if (!connection) throw unavailable();
  return driveStorage(connection);
}

// ---------- Conexão da Sociedade com o Drive ----------

// O histórico nunca guarda o token nem o id da pasta.
const shown = (row: { accountEmail: string | null; uploadToDrive: boolean }) => ({
  accountEmail: row.accountEmail,
  uploadToDrive: row.uploadToDrive,
});

/** Onde a sociedade guarda os comprovantes: este computador ou o Google Drive. */
export async function driveStatus(orgId: string) {
  const row = await connectionOf(orgId);
  return {
    configured: driveConfigured(),
    redirectUri: driveRedirectUri(),
    connection: row
      ? { accountEmail: row.accountEmail, uploadToDrive: row.uploadToDrive, connectedAt: row.updatedAt }
      : null,
  };
}

export async function setUploadToDrive(actor: Actor, uploadToDrive: boolean) {
  const after = await orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = eq(schema.driveConnections.organizationId, orgId);
    const [before] = await tx.select().from(schema.driveConnections).where(where);
    if (!before) throw refuse("not_found", 404);
    const [after] = await tx
      .update(schema.driveConnections)
      .set({ uploadToDrive, updatedAt: new Date() })
      .where(where)
      .returning();
    await audit({
      entity: "drive_connection",
      entityId: orgId,
      action: "update",
      before: shown(before),
      after: shown(after!),
    });
    return after!;
  });
  return shown(after);
}

/** Volta do Google: confere o state assinado e grava a conexão. Devolve o resultado para a tela de Contas. */
export async function finishDriveConnection(stateText: string, userId: string | null, code: string | undefined) {
  const state = readState(stateText);
  // Mesmo usuário que pediu e ainda na diretoria deste ano: o state não serve para outra pessoa nem outra sociedade.
  if (!state || state.userId !== userId || !(await currentMandate(state.orgId, userId))) throw refuse("forbidden", 403);
  const orgId = state.orgId;
  if (!code) return { orgId, result: "cancelado" as const };
  const [org] = await db
    .select({ name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, orgId));
  let connected: Awaited<ReturnType<typeof connectDrive>>;
  try {
    connected = await connectDrive(code, `Comprovantes - ${org!.name}`);
  } catch (err) {
    console.error("[drive] falha ao conectar", err);
    return { orgId, result: "erro" as const };
  }

  // Fora do /orgs, quem escreve vem do state assinado.
  await orgWrite({ orgId, mandate: { userId } }, async ({ tx, audit }) => {
    const [before] = await tx
      .select()
      .from(schema.driveConnections)
      .where(eq(schema.driveConnections.organizationId, orgId));
    const values = {
      ...connected,
      refreshToken: encryptToken(connected.refreshToken),
      uploadToDrive: true,
      connectedBy: userId,
      updatedAt: new Date(),
    };
    const [after] = await tx
      .insert(schema.driveConnections)
      .values({ organizationId: orgId, ...values })
      .onConflictDoUpdate({ target: schema.driveConnections.organizationId, set: values })
      .returning();
    await audit({
      entity: "drive_connection",
      entityId: orgId,
      action: before ? "update" : "create",
      before: before ? shown(before) : undefined,
      after: shown(after!),
    });
  });
  forgetAccessToken(orgId);
  return { orgId, result: "conectado" as const };
}
