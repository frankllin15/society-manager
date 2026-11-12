import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { createFixture } from "../test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let treasurer = "";
let outsider = "";
let transactionId = "";

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // "%PDF-1.4"
type Attachment = { id: string; ref: string; fileName: string; provider: string };

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  treasurer = await f.user(org, "treasurer");
  outsider = await f.user(otherOrg, "treasurer");
  const [account] = await db.insert(schema.accounts).values({ organizationId: org, name: "Nubank", kind: "bank" }).returning();
  const [tx] = await db
    .insert(schema.transactions)
    .values({ organizationId: org, accountId: account!.id, date: "2025-06-28", direction: "out", category: "purchase", amount: 43_345, description: "Churrasco aniversário" })
    .returning();
  transactionId = tx!.id;
});
afterAll(async () => {
  // Remove do disco o que algum teste deixou para trás.
  for (const a of await db.select().from(schema.attachments).where(eq(schema.attachments.organizationId, org))) {
    if (a.provider === "local") await storage.delete(a.ref);
  }
  await f.cleanup();
});

const upload = (user: string, file: File, o = org, txId = transactionId) => {
  const form = new FormData();
  form.set("transactionId", txId);
  form.set("file", file);
  return f.app.request(`/api/orgs/${o}/attachments`, { method: "POST", body: form, headers: { "x-test-user": user } });
};

test("uploads a receipt, lists it with the transaction and serves the same bytes safely", async () => {
  const res = await upload(treasurer, new File([pdf], "../../nota fiscal.pdf", { type: "application/pdf" }));
  expect(res.status).toBe(201);
  const a = (await res.json()) as Attachment;
  expect(a.fileName).toBe(".._.._nota fiscal.pdf");

  const book = (await (await f.request(`/api/orgs/${org}/transactions?year=2025`, treasurer)).json()) as { rows: { attachments: { id: string }[] }[] };
  expect(book.rows[0]!.attachments.map((x) => x.id)).toEqual([a.id]);

  const file = await f.request(`/api/orgs/${org}/attachments/${a.id}`, treasurer);
  expect(file.status).toBe(200);
  expect(file.headers.get("x-content-type-options")).toBe("nosniff");
  expect(file.headers.get("content-security-policy")).toContain("sandbox");
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(pdf);
});

test("rejects other file types and files that are too large", async () => {
  expect((await upload(treasurer, new File(["<script>alert(1)</script>"], "x.html", { type: "text/html" }))).status).toBe(400);
  expect((await upload(treasurer, new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf", { type: "application/pdf" }))).status).toBe(400);
});

test("another organization can neither attach to nor read these receipts", async () => {
  expect((await upload(outsider, new File([pdf], "x.pdf", { type: "application/pdf" }), otherOrg)).status).toBe(404);
  const [a] = await db.select().from(schema.attachments).where(eq(schema.attachments.organizationId, org));
  expect((await f.request(`/api/orgs/${otherOrg}/attachments/${a!.id}`, outsider)).status).toBe(404);
});

test("an external link redirects, and deleting a file removes it from storage", async () => {
  const link = await f.request(`/api/orgs/${org}/attachments/link`, treasurer, {
    method: "POST",
    body: { transactionId, url: "https://drive.google.com/open?id=abc", fileName: "bolo.jpg" },
  });
  expect(link.status).toBe(201);
  const { id: linkId } = (await link.json()) as Attachment;
  const redirect = await f.request(`/api/orgs/${org}/attachments/${linkId}`, treasurer);
  expect(redirect.status).toBe(302);
  expect(redirect.headers.get("location")).toBe("https://drive.google.com/open?id=abc");

  const http = await f.request(`/api/orgs/${org}/attachments/link`, treasurer, {
    method: "POST",
    body: { transactionId, url: "http://example.com/x", fileName: "x" },
  });
  expect(http.status).toBe(400);

  const uploaded = (await (await upload(treasurer, new File([pdf], "y.pdf", { type: "application/pdf" }))).json()) as Attachment;
  expect(await storage.get(uploaded.ref)).not.toBeNull();
  expect((await f.request(`/api/orgs/${org}/attachments/${uploaded.id}`, treasurer, { method: "DELETE" })).status).toBe(200);
  expect(await storage.get(uploaded.ref)).toBeNull();
});
