import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let treasurer = "";
let outsider = "";

type Page = { rows: { id: string; entity: string; action: string; userEmail: string; after: Record<string, unknown> | null }[]; nextBefore: string | null };
const history = async (query: string, user = treasurer, o = org) => (await f.request(`/api/orgs/${o}/history?${query}`, user)).json() as Promise<Page>;

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  treasurer = await f.user(org, "treasurer");
  outsider = await f.user(otherOrg, "president");
  const [cash, bank] = await db
    .insert(schema.accounts)
    .values([
      { organizationId: org, name: "Espécie", kind: "cash" },
      { organizationId: org, name: "Nubank", kind: "bank" },
    ])
    .returning();
  // Uma transferência grava dois registros na mesma transação, com o mesmo instante.
  for (const amount of [1_000, 2_000, 3_000]) {
    await f.request(`/api/orgs/${org}/transactions/transfer`, treasurer, {
      method: "POST",
      body: { date: "2026-05-02", fromAccountId: cash!.id, toAccountId: bank!.id, amount },
    });
  }
  await f.request(`/api/orgs/${org}/accounts`, treasurer, { method: "POST", body: { name: "Caixinha", kind: "cash" } });
});
afterAll(() => f.cleanup());

test("newest first, with who did it", async () => {
  const page = await history("limit=50");
  expect(page.rows).toHaveLength(7);
  expect(page.rows[0]).toMatchObject({ entity: "account", action: "create", after: expect.objectContaining({ name: "Caixinha" }) });
  expect(page.rows[0]!.userEmail).toContain("@test.local");
  expect(page.nextBefore).toBeNull();
});

test("sends the names of the accounts the records point to", async () => {
  const page = (await history("entity=transaction")) as Page & { names: Record<string, string> };
  expect(Object.values(page.names).sort()).toEqual(["Espécie", "Nubank"]);
});

test("paging one by one visits every record, even those saved in the same transaction", async () => {
  const seen: string[] = [];
  let cursor: string | null = "";
  while (cursor !== null) {
    const page = await history(`limit=1${cursor ? `&before=${encodeURIComponent(cursor)}` : ""}`);
    seen.push(...page.rows.map((r) => r.id));
    cursor = page.nextBefore;
  }
  expect(seen).toHaveLength(7);
  expect(new Set(seen).size).toBe(7);
});

test("filters by entity and keeps other societies out", async () => {
  expect((await history("entity=transaction")).rows).toHaveLength(6);
  expect((await f.request(`/api/orgs/${org}/history`, outsider)).status).toBe(403);
  expect((await history("limit=50", outsider, otherOrg)).rows).toEqual([]);
});
