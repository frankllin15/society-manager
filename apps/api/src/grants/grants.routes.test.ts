import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { eq } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let treasurer = "";
let outsider = "";
let account = "";
let grant = "";

type Grant = {
  id: string;
  purpose: string;
  entries: { id: string }[];
  execution: {
    approved: number;
    received: number;
    spent: number;
    returned: number;
    toReceive: number;
    balance: number;
  };
};

const url = (path = "") => `/api/orgs/${org}/grants${path}`;
const list = async () => (await (await f.request(url("?year=2026"), treasurer)).json()) as Grant[];
const entry = (body: object) =>
  f.request(`/api/orgs/${org}/entries`, treasurer, {
    method: "POST",
    body: { date: "2026-04-10", accountId: account, ...body },
  });

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  treasurer = await f.user(org, "treasurer");
  outsider = await f.user(otherOrg, "president");
  account = (await f.account(org, { name: "Nubank" })).id;
  const res = await f.request(url(), treasurer, {
    method: "POST",
    body: { year: 2026, purpose: "Acampamento com a UPA", approvedAmount: 500_000, approvedOn: "2026-03-15" },
  });
  expect(res.status).toBe(201);
  grant = ((await res.json()) as { id: string }).id;
});
afterAll(() => f.cleanup());

test("execution comes from the linked cash entries", async () => {
  await entry({ description: "Verba do acampamento", category: "council_grant", amount: 447_302, grantId: grant });
  await entry({ description: "Sítio", category: "event_expense", amount: 300_000, grantId: grant });
  await entry({ description: "Alimentação", category: "purchase", amount: 140_000, grantId: grant });
  await entry({ description: "Sobra devolvida", category: "council_refund", amount: 7_302, grantId: grant });
  await entry({ description: "Outra compra, sem verba", category: "purchase", amount: 9_999 });

  const [g] = await list();
  expect(g!.execution).toEqual({
    approved: 500_000,
    received: 447_302,
    spent: 440_000,
    returned: 7_302,
    toReceive: 52_698,
    balance: 0,
  });
  expect(g!.entries).toHaveLength(4);
});

test("deleted cash entries no longer count", async () => {
  const [g] = await list();
  const alimentacao = g!.entries[2]!;
  await f.request(`/api/orgs/${org}/entries/${alimentacao.id}`, treasurer, { method: "DELETE" });
  expect((await list())[0]!.execution.spent).toBe(300_000);
});

test("a grant from another society cannot be linked or changed", async () => {
  const [foreign] = await db
    .insert(schema.councilGrants)
    .values({ organizationId: otherOrg, year: 2026, purpose: "Alheia", approvedAmount: 1_000 })
    .returning();
  expect((await entry({ description: "x", category: "purchase", amount: 100, grantId: foreign!.id })).status).toBe(400);
  const res = await f.request(`/api/orgs/${otherOrg}/grants/${grant}`, outsider, {
    method: "PATCH",
    body: { year: 2026, purpose: "Hack", approvedAmount: 1 },
  });
  expect(res.status).toBe(404);
});

test("deleting the grant keeps the cash entries, unlinked", async () => {
  const [g] = await list();
  const ids = g!.entries.map((e) => e.id);
  expect((await f.request(url(`/${grant}`), treasurer, { method: "DELETE" })).status).toBe(200);
  const [tx] = await db.select().from(schema.entries).where(eq(schema.entries.id, ids[0]!));
  expect(tx).toMatchObject({ grantId: null, deletedAt: null });
  expect(await list()).toEqual([]);
});
