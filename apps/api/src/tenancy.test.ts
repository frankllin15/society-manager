import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { createFixture, currentYear } from "./test-fixture";

const f = createFixture();
let orgA = "";
let orgB = "";
let user = "";

beforeAll(async () => {
  orgA = await f.org("Org A");
  orgB = await f.org("Org B");
  user = await f.user(orgA, "treasurer");
  await db.insert(schema.accounts).values([
    { organizationId: orgA, name: "Conta A", kind: "bank" },
    { organizationId: orgB, name: "Conta B", kind: "bank" },
  ]);
});
afterAll(() => f.cleanup());

test("lists only the accounts of the organization the user has a mandate in", async () => {
  const res = await f.request(`/api/orgs/${orgA}/accounts`, user);
  expect(res.status).toBe(200);
  expect(((await res.json()) as { name: string }[]).map((r) => r.name)).toEqual(["Conta A"]);
});

test("forbids reading another organization's data", async () => {
  expect((await f.request(`/api/orgs/${orgB}/accounts`, user)).status).toBe(403);
});

test("forbids a malformed organization id", async () => {
  expect((await f.request(`/api/orgs/not-a-uuid/accounts`, user)).status).toBe(403);
});

test("requires a session", async () => {
  expect((await f.request(`/api/orgs/${orgA}/accounts`)).status).toBe(401);
});

test("ignores mandates from past years", async () => {
  await db.update(schema.mandates).set({ year: currentYear - 1 }).where(eq(schema.mandates.userId, user));
  expect((await f.request(`/api/orgs/${orgA}/accounts`, user)).status).toBe(403);
  await db.update(schema.mandates).set({ year: currentYear }).where(eq(schema.mandates.userId, user));
});
