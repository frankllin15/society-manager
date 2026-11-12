import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let president = "";
let secretary = "";

const params2026 = { monthlyFee: 1_000, minimumWage: 162_100, duesRateBps: 200, openingBalance: 19_640 };

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  president = await f.user(org, "president");
  secretary = await f.user(org, "first_secretary");
});
afterAll(() => f.cleanup());

const auditFor = (entityId: string) =>
  db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.organizationId, org), eq(schema.auditLogs.entityId, entityId)));

test("president saves the social year and the change is audited", async () => {
  const created = await f.request(`/api/orgs/${org}/social-years/2026`, president, { method: "PUT", body: params2026 });
  expect(created.status).toBe(200);
  const row = (await created.json()) as { id: string; year: number };
  expect(row.year).toBe(2026);

  await f.request(`/api/orgs/${org}/social-years/2026`, president, { method: "PUT", body: { ...params2026, monthlyFee: 1_500 } });
  const logs = await auditFor(row.id);
  expect(logs.map((l) => l.action).sort()).toEqual(["create", "update"]);
  const update = logs.find((l) => l.action === "update")!;
  expect((update.before as { monthlyFee: number }).monthlyFee).toBe(1_000);
  expect((update.after as { monthlyFee: number }).monthlyFee).toBe(1_500);
  expect(update.userId).toBe(president);
});

test("any board member can change the social year parameters", async () => {
  const res = await f.request(`/api/orgs/${org}/social-years/2026`, secretary, { method: "PUT", body: { ...params2026, monthlyFee: 2_000 } });
  expect(res.status).toBe(200);
});

test("invalid parameters are rejected", async () => {
  const res = await f.request(`/api/orgs/${org}/social-years/2026`, president, {
    method: "PUT",
    body: { ...params2026, duesRateBps: 20_000 },
  });
  expect(res.status).toBe(400);
});

test("any board member creates and renames an account, with audit", async () => {
  const created = await f.request(`/api/orgs/${org}/accounts`, secretary, { method: "POST", body: { name: "Nubank", kind: "bank" } });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };

  const renamed = await f.request(`/api/orgs/${org}/accounts/${id}`, secretary, { method: "PATCH", body: { name: "Nubank UMP" } });
  expect(((await renamed.json()) as { name: string }).name).toBe("Nubank UMP");
  expect((await auditFor(id)).length).toBe(2);
});

test("cannot edit an account of another organization through its own org route", async () => {
  const [foreign] = await db.insert(schema.accounts).values({ organizationId: otherOrg, name: "Alheia", kind: "cash" }).returning();
  const res = await f.request(`/api/orgs/${org}/accounts/${foreign!.id}`, president, { method: "PATCH", body: { name: "x" } });
  expect(res.status).toBe(404);
  const [still] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, foreign!.id));
  expect(still!.name).toBe("Alheia");
});
