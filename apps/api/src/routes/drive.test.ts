import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { decryptToken, encryptToken, readState, signState } from "../drive";
import { storage } from "../storage";
import { createFixture } from "../test-fixture";

// O Google é simulado: cada chamada fica registrada e responde como a API do Drive.
const f = createFixture();
let org = "";
let otherOrg = "";
let treasurer = "";
let outsider = "";
let transactionId = "";
const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
const driveFiles = new Map<string, Uint8Array>();
const calls: string[] = [];
const realFetch = globalThis.fetch;
const env = { ...process.env };

beforeAll(async () => {
  process.env.GOOGLE_CLIENT_ID = "client";
  process.env.GOOGLE_CLIENT_SECRET = "secret";
  process.env.BETTER_AUTH_SECRET ??= "test-secret";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url.split("?")[0]}`);
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      const body = new URLSearchParams(String(init?.body));
      const idToken = `x.${Buffer.from(JSON.stringify({ email: "tesouraria@gmail.com" })).toString("base64url")}.y`;
      return Response.json(body.get("grant_type") === "authorization_code" ? { access_token: "a1", expires_in: 3600, refresh_token: "refresh-1", id_token: idToken } : { access_token: "a2", expires_in: 3600 });
    }
    if (url.startsWith("https://www.googleapis.com/upload/drive/v3/files")) {
      const id = `drive-${driveFiles.size + 1}`;
      driveFiles.set(id, new Uint8Array(await ((init!.body as FormData).get("file") as Blob).arrayBuffer()));
      return Response.json({ id });
    }
    const id = url.match(/files\/([^?]+)/)?.[1];
    if (method === "POST") return Response.json({ id: "folder-1" });
    if (!id || !driveFiles.has(id)) return new Response("not found", { status: 404 });
    if (method === "DELETE") return driveFiles.delete(id), new Response(null, { status: 204 });
    return new Response(new Blob([driveFiles.get(id)! as Uint8Array<ArrayBuffer>]));
  }) as typeof fetch;

  org = await f.org("Org Drive");
  otherOrg = await f.org("Outra");
  treasurer = await f.user(org, "treasurer");
  outsider = await f.user(otherOrg, "treasurer");
  const [account] = await db.insert(schema.accounts).values({ organizationId: org, name: "Nubank", kind: "bank" }).returning();
  const [tx] = await db
    .insert(schema.transactions)
    .values({ organizationId: org, accountId: account!.id, date: "2025-06-28", direction: "out", category: "purchase", amount: 1000, description: "Bolo" })
    .returning();
  transactionId = tx!.id;
});
afterAll(async () => {
  globalThis.fetch = realFetch;
  process.env = env;
  for (const a of await db.select().from(schema.attachments).where(eq(schema.attachments.organizationId, org))) {
    if (a.provider === "local") await storage.delete(a.ref);
  }
  await f.cleanup();
});

const upload = () => {
  const form = new FormData();
  form.set("transactionId", transactionId);
  form.set("file", new File([pdf], "nota.pdf", { type: "application/pdf" }));
  return f.app.request(`/api/orgs/${org}/attachments`, { method: "POST", body: form, headers: { "x-test-user": treasurer } });
};

test("the token is sealed and the OAuth state is signed, short-lived and tied to who asked", () => {
  const sealed = encryptToken("refresh-1");
  expect(sealed).not.toContain("refresh-1");
  expect(decryptToken(sealed)).toBe("refresh-1");
  const tampered = Buffer.from(sealed, "base64");
  tampered[tampered.length - 1]! ^= 1;
  expect(() => decryptToken(tampered.toString("base64"))).toThrow();

  const state = signState(org, treasurer, 0);
  expect(readState(state, 1000)).toMatchObject({ orgId: org, userId: treasurer });
  expect(readState(state, 11 * 60_000)).toBeNull();
  const [payload] = state.split(".");
  expect(readState(`${Buffer.from(JSON.stringify({ orgId: otherOrg, userId: treasurer, exp: Date.now() + 60_000 })).toString("base64url")}.${state.split(".")[1]}`)).toBeNull();
  expect(readState(`${payload}.forged`)).toBeNull();
});

test("connecting goes to Google, and only the same user's callback saves the connection", async () => {
  const start = await f.request(`/api/orgs/${org}/drive/connect`, treasurer);
  expect(start.status).toBe(302);
  const location = new URL(start.headers.get("location")!);
  expect(location.hostname).toBe("accounts.google.com");
  expect(location.searchParams.get("scope")).toContain("drive.file");
  const state = location.searchParams.get("state")!;

  expect((await f.request(`/api/drive/callback?code=c&state=${encodeURIComponent(state)}`, outsider)).status).toBe(403);
  expect((await f.request(`/api/drive/callback?code=c&state=forged`, treasurer)).status).toBe(403);

  const done = await f.request(`/api/drive/callback?code=c&state=${encodeURIComponent(state)}`, treasurer);
  expect(done.headers.get("location")).toEndWith(`/sociedades/${org}/contas?drive=conectado`);
  const [row] = await db.select().from(schema.driveConnections).where(eq(schema.driveConnections.organizationId, org));
  expect(row).toMatchObject({ folderId: "folder-1", accountEmail: "tesouraria@gmail.com", uploadToDrive: true });
  expect(row!.refreshToken).not.toContain("refresh-1");

  const info = (await (await f.request(`/api/orgs/${org}/drive`, treasurer)).json()) as Record<string, unknown>;
  expect(JSON.stringify(info)).not.toContain(row!.refreshToken);
  expect(info.connection).toMatchObject({ accountEmail: "tesouraria@gmail.com", uploadToDrive: true });
  expect((await f.request(`/api/orgs/${org}/drive`, outsider)).status).toBe(403);
  const [log] = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entity, "drive_connection"));
  expect(JSON.stringify(log)).not.toContain(row!.refreshToken);
});

test("receipts go to Drive while it is chosen, and older ones keep opening from where they were saved", async () => {
  const toDrive = (await (await upload()).json()) as { id: string; provider: string; ref: string };
  expect(toDrive).toMatchObject({ provider: "drive", ref: "drive-1" });
  expect(new Uint8Array(await (await f.request(`/api/orgs/${org}/attachments/${toDrive.id}`, treasurer)).arrayBuffer())).toEqual(pdf);

  expect((await f.request(`/api/orgs/${org}/drive`, treasurer, { method: "PATCH", body: { uploadToDrive: false } })).status).toBe(200);
  const local = (await (await upload()).json()) as { provider: string };
  expect(local.provider).toBe("local");
  expect((await f.request(`/api/orgs/${org}/attachments/${toDrive.id}`, treasurer)).status).toBe(200);

  expect((await f.request(`/api/orgs/${org}/attachments/${toDrive.id}`, treasurer, { method: "DELETE" })).status).toBe(200);
  expect(driveFiles.has("drive-1")).toBe(false);
  expect(calls).toContain("DELETE https://www.googleapis.com/drive/v3/files/drive-1");
});

test("a Drive failure is reported instead of losing the upload silently", async () => {
  await f.request(`/api/orgs/${org}/drive`, treasurer, { method: "PATCH", body: { uploadToDrive: true } });
  const fake = globalThis.fetch;
  globalThis.fetch = (async () => new Response("boom", { status: 500 })) as unknown as typeof fetch;
  try {
    const [before] = await db.select({ n: schema.attachments.id }).from(schema.attachments).where(eq(schema.attachments.organizationId, org));
    const res = await upload();
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toBe("drive_unavailable");
    const after = await db.select({ n: schema.attachments.id }).from(schema.attachments).where(eq(schema.attachments.organizationId, org));
    expect(after.map((a) => a.n)).toContain(before!.n);
    expect(after).toHaveLength(1);
  } finally {
    globalThis.fetch = fake;
  }
});
