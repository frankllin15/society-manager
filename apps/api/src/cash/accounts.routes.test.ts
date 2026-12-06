import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { and, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let president = "";
let secretary = "";

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  president = await f.user(org, "president");
  secretary = await f.user(org, "first_secretary");
});
afterAll(() => f.cleanup());

const auditFor = (entityId: string) =>
  db
    .select()
    .from(schema.auditLogs)
    .where(and(eq(schema.auditLogs.organizationId, org), eq(schema.auditLogs.entityId, entityId)));

test("any board member creates and renames an account, with audit", async () => {
  const created = await f.request(`/api/orgs/${org}/accounts`, secretary, {
    method: "POST",
    body: { name: "Nubank", kind: "bank" },
  });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };

  const renamed = await f.request(`/api/orgs/${org}/accounts/${id}`, secretary, {
    method: "PATCH",
    body: { name: "Nubank UMP" },
  });
  expect(((await renamed.json()) as { name: string }).name).toBe("Nubank UMP");
  expect((await auditFor(id)).length).toBe(2);
});

test("cannot edit an account of another organization through its own org route", async () => {
  const foreign = await f.account(otherOrg, { name: "Alheia", kind: "cash" });
  const res = await f.request(`/api/orgs/${org}/accounts/${foreign.id}`, president, {
    method: "PATCH",
    body: { name: "x" },
  });
  expect(res.status).toBe(404);
  const [still] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, foreign.id));
  expect(still!.name).toBe("Alheia");
});

test("an account is deactivated only with zero balance, and can be reactivated", async () => {
  const { id } = await f.account(org, { name: "Conta Antiga" });
  const patch = (archived: boolean) =>
    f.request(`/api/orgs/${org}/accounts/${id}`, president, { method: "PATCH", body: { archived } });
  const tx = await f.entry(org, { date: "2026-03-01", description: "Oferta", accountId: id });
  const refused = await patch(true);
  expect(refused.status).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toBe("account_has_balance");

  await db.update(schema.entries).set({ deletedAt: new Date() }).where(eq(schema.entries.id, tx.id));
  const archived = await patch(true);
  expect(((await archived.json()) as { archivedAt: string | null }).archivedAt).not.toBeNull();
  expect(((await (await patch(false)).json()) as { archivedAt: string | null }).archivedAt).toBeNull();
});
