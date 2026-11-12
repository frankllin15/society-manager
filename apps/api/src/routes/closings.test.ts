import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let secretary = "";
let outsider = "";
let bank = "";
let cash = "";
let marchEntry = "";
let aprilEntry = "";

const url = (path = "") => `/api/orgs/${org}${path}`;
const close = (month: number, user = secretary, o = org) =>
  f.request(`/api/orgs/${o}/closings`, user, { method: "POST", body: { year: 2025, month } });
const entry = { description: "Lanche", category: "purchase", amount: 2_000 };

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "second_secretary");
  outsider = await f.user(otherOrg, "president");
  const [b, c] = await db
    .insert(schema.accounts)
    .values([
      { organizationId: org, name: "Nubank", kind: "bank" },
      { organizationId: org, name: "Espécie", kind: "cash" },
    ])
    .returning();
  bank = b!.id;
  cash = c!.id;
  const [m, a] = await db
    .insert(schema.transactions)
    .values([
      { organizationId: org, accountId: bank, date: "2025-03-10", direction: "out", ...entry, category: "purchase" },
      { organizationId: org, accountId: bank, date: "2025-04-10", direction: "out", ...entry, category: "purchase" },
    ])
    .returning();
  marchEntry = m!.id;
  aprilEntry = a!.id;
  expect((await close(3)).status).toBe(201);
});
afterAll(() => f.cleanup());

test("closing twice is refused and the closing is listed with who closed it", async () => {
  expect((await close(3)).status).toBe(409);
  const list = (await (await f.request(url("/closings?year=2025"), secretary)).json()) as { month: number; closedBy: string }[];
  expect(list.map((c) => c.month)).toEqual([3]);
  expect(list[0]!.closedBy).toContain("@test.local");
});

test("nothing dated in a closed month can be created, edited or deleted", async () => {
  const create = await f.request(url("/transactions"), secretary, { method: "POST", body: { ...entry, date: "2025-03-20", accountId: bank } });
  expect(create.status).toBe(409);
  expect(await create.json()).toEqual({ error: "month_closed", month: "03/2025" });

  expect((await f.request(url(`/transactions/${marchEntry}`), secretary, { method: "PATCH", body: { amount: 1 } })).status).toBe(409);
  expect((await f.request(url(`/transactions/${marchEntry}`), secretary, { method: "DELETE" })).status).toBe(409);

  const transfer = { date: "2025-03-05", fromAccountId: cash, toAccountId: bank, amount: 100 };
  expect((await f.request(url("/transactions/transfer"), secretary, { method: "POST", body: transfer })).status).toBe(409);
});

test("an entry cannot be moved into or out of a closed month", async () => {
  const into = await f.request(url(`/transactions/${aprilEntry}`), secretary, { method: "PATCH", body: { date: "2025-03-31" } });
  expect(into.status).toBe(409);
  const outOf = await f.request(url(`/transactions/${marchEntry}`), secretary, { method: "PATCH", body: { date: "2025-04-01" } });
  expect(outOf.status).toBe(409);
  expect((await f.request(url(`/transactions/${aprilEntry}`), secretary, { method: "PATCH", body: { amount: 2_500 } })).status).toBe(200);
});

test("a fee payment dated in a closed month is refused", async () => {
  const [person] = await db.insert(schema.people).values({ organizationId: org, fullName: "Sócia Teste" }).returning();
  await db.insert(schema.memberships).values({ organizationId: org, personId: person!.id, type: "active", enrolledAt: "2025-01-01" });
  const pay = await f.request(url("/monthly-fees"), secretary, {
    method: "POST",
    body: { date: "2025-03-15", accountId: bank, amount: 1_000, year: 2025, coverages: [{ personId: person!.id, months: [3] }] },
  });
  expect(pay.status).toBe(409);
});

test("another society cannot reopen this month; reopening is audited and unlocks edits", async () => {
  expect((await f.request(`/api/orgs/${otherOrg}/closings/2025/3`, outsider, { method: "DELETE" })).status).toBe(404);

  expect((await f.request(url("/closings/2025/3"), secretary, { method: "DELETE" })).status).toBe(200);
  expect((await f.request(url(`/transactions/${marchEntry}`), secretary, { method: "PATCH", body: { amount: 1_500 } })).status).toBe(200);

  const logs = await db
    .select()
    .from(schema.auditLogs)
    .where(and(eq(schema.auditLogs.organizationId, org), eq(schema.auditLogs.entity, "month_closing")));
  expect(logs.map((l) => l.action).sort()).toEqual(["create", "delete"]);
});
