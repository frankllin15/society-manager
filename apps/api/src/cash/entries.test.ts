import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../platform/db";
import { lockOrganization } from "../platform/org-write";
import { createFixture, refusalOf, sourceFiles } from "../platform/test-fixture";
import { withEntries } from "./entries";

const f = createFixture();
let org = "";
let user = "";
let bank = "";
const actor = () => ({ orgId: org, mandate: { userId: user } });
const purchase = (date: string) => ({
  date,
  description: "Lanche",
  category: "purchase" as const,
  amount: 1_500,
  accountId: bank,
});

async function waitForLockWait() {
  for (let i = 0; i < 100; i++) {
    const waiting = await db.execute(
      sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if (waiting.length) return;
    await Bun.sleep(20);
  }
  throw new Error("the write never waited for a lock");
}

beforeAll(async () => {
  org = await f.org("Org");
  user = await f.user(org, "treasurer");
  bank = (await f.account(org)).id;
});
afterAll(() => f.cleanup());

test("an entry written while its month is being closed waits for the closing and is refused", async () => {
  let locked!: () => void;
  let release!: () => void;
  const hasLock = new Promise<void>((r) => (locked = r));
  const gate = new Promise<void>((r) => (release = r));
  const closing = db.transaction(async (tx) => {
    await lockOrganization(tx, org);
    await tx.insert(schema.monthClosings).values({ organizationId: org, year: 2024, month: 3, closedBy: user });
    locked();
    await gate;
  });
  await hasLock;
  const writing = refusalOf(withEntries(actor(), (entries) => entries.create(purchase("2024-03-15"))));
  // Solta o fechamento só quando a gravação já está parada esperando trava; antes disso ela poderia ver o mês já fechado.
  await waitForLockWait();
  release();
  await closing;
  expect(await writing).toBe("month_closed");
});

test("a grant with an entry in a closed month is not deleted; in open months its entries are unlinked with history", async () => {
  const [grant] = await db
    .insert(schema.councilGrants)
    .values({ organizationId: org, year: 2024, purpose: "Retiro", approvedAmount: 10_000 })
    .returning();
  const closed = await withEntries(actor(), (entries) =>
    entries.create({ ...purchase("2024-02-10"), grantId: grant!.id }),
  );
  await db.insert(schema.monthClosings).values({ organizationId: org, year: 2024, month: 2, closedBy: user });

  expect((await f.request(`/api/orgs/${org}/grants/${grant!.id}`, user, { method: "DELETE" })).status).toBe(409);
  expect(await db.select().from(schema.councilGrants).where(eq(schema.councilGrants.id, grant!.id))).toHaveLength(1);

  await db
    .delete(schema.monthClosings)
    .where(and(eq(schema.monthClosings.organizationId, org), eq(schema.monthClosings.month, 2)));
  expect((await f.request(`/api/orgs/${org}/grants/${grant!.id}`, user, { method: "DELETE" })).status).toBe(200);
  const [after] = await db.select().from(schema.entries).where(eq(schema.entries.id, closed.id));
  expect(after!.grantId).toBeNull();
  const history = await db
    .select()
    .from(schema.auditLogs)
    .where(and(eq(schema.auditLogs.entity, "entry"), eq(schema.auditLogs.entityId, closed.id)));
  expect(history.map((h) => h.action)).toEqual(["create", "update"]);
});

test("an ACI entry is removed only by the ACI screen", async () => {
  const aci = await withEntries(actor(), (entries) =>
    entries.create({ ...purchase("2024-05-10"), category: "federation_dues" }, "aci"),
  );
  expect(aci.origin).toBe("aci");
  expect(await refusalOf(withEntries(actor(), (entries) => entries.remove(aci.id)))).toBe("use_aci");
  expect(await refusalOf(withEntries(actor(), (entries) => entries.update(aci.id, { amount: 1 })))).toBe("use_aci");
  await withEntries(actor(), (entries) => entries.remove(aci.id, "aci"));
  const [row] = await db.select().from(schema.entries).where(eq(schema.entries.id, aci.id));
  expect(row!.deletedAt).not.toBeNull();
});

test("a refusal rolls back everything written before it in the same transaction", async () => {
  const before = await db.select().from(schema.entries).where(eq(schema.entries.organizationId, org));
  const result = await refusalOf(
    withEntries(actor(), async (entries) => {
      await entries.create(purchase("2024-06-01"));
      await entries.create({ ...purchase("2024-06-02"), category: "monthly_fee" });
    }),
  );
  expect(result).toBe("use_monthly_fees");
  expect(await db.select().from(schema.entries).where(eq(schema.entries.organizationId, org))).toHaveLength(
    before.length,
  );
});

// Só o módulo entries grava lançamentos: assim a trava, o mês fechado e o histórico valem para todo mundo.
test("no code outside the entries module writes entries", () => {
  const allowed = ["cash/entries.ts", "platform/test-fixture.ts"];
  const writers = sourceFiles().filter(
    (f) => !allowed.includes(f.path) && /\.(insert|update|delete)\(\s*schema\.entries\s*\)/.test(f.text),
  );
  expect(writers.map((f) => f.path)).toEqual([]);
});
