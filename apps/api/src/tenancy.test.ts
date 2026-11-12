// Teste de integração: precisa do Postgres rodando (bun run db:up && bun run db:migrate).
import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { createApp } from "./app";
import { db } from "./db";

const app = createApp(async (req) => req.headers.get("x-test-user"));
const userId = `test-${crypto.randomUUID()}`;
let orgA = "";
let orgB = "";

beforeAll(async () => {
  await db.insert(schema.authUsers).values({ id: userId, name: "Test", email: `${userId}@test.local` });
  const orgs = await db.insert(schema.organizations).values([{ name: "Org A" }, { name: "Org B" }]).returning();
  orgA = orgs[0]!.id;
  orgB = orgs[1]!.id;
  await db.insert(schema.mandates).values({ organizationId: orgA, userId, role: "treasurer", year: new Date().getFullYear() });
  await db.insert(schema.accounts).values([
    { organizationId: orgA, name: "Conta A", kind: "bank" },
    { organizationId: orgB, name: "Conta B", kind: "bank" },
  ]);
});

afterAll(async () => {
  await db.delete(schema.accounts).where(inArray(schema.accounts.organizationId, [orgA, orgB]));
  await db.delete(schema.mandates).where(eq(schema.mandates.userId, userId));
  await db.delete(schema.organizations).where(inArray(schema.organizations.id, [orgA, orgB]));
  await db.delete(schema.authUsers).where(eq(schema.authUsers.id, userId));
});

const get = (path: string, user?: string) =>
  app.request(path, { headers: user ? { "x-test-user": user } : {} });

test("lists only the accounts of the organization the user has a mandate in", async () => {
  const res = await get(`/api/orgs/${orgA}/accounts`, userId);
  expect(res.status).toBe(200);
  const rows = (await res.json()) as { name: string }[];
  expect(rows.map((r) => r.name)).toEqual(["Conta A"]);
});

test("forbids reading another organization's data", async () => {
  expect((await get(`/api/orgs/${orgB}/accounts`, userId)).status).toBe(403);
});

test("forbids a malformed organization id", async () => {
  expect((await get(`/api/orgs/not-a-uuid/accounts`, userId)).status).toBe(403);
});

test("requires a session", async () => {
  expect((await get(`/api/orgs/${orgA}/accounts`)).status).toBe(401);
});

test("ignores mandates from past years", async () => {
  await db.update(schema.mandates).set({ year: new Date().getFullYear() - 1 }).where(eq(schema.mandates.userId, userId));
  expect((await get(`/api/orgs/${orgA}/accounts`, userId)).status).toBe(403);
  await db.update(schema.mandates).set({ year: new Date().getFullYear() }).where(eq(schema.mandates.userId, userId));
});
