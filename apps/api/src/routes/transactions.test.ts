import { schema } from "@sm/db";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let treasurer = "";
let account = "";
let foreignAccount = "";
let foreignPerson = "";

type Row = { id: string; direction: string; category: string; amount: number };

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  treasurer = await f.user(org, "treasurer");
  const [own, foreign] = await db
    .insert(schema.accounts)
    .values([
      { organizationId: org, name: "Nubank", kind: "bank" },
      { organizationId: otherOrg, name: "Alheia", kind: "bank" },
    ])
    .returning();
  account = own!.id;
  foreignAccount = foreign!.id;
  const [person] = await db.insert(schema.people).values({ organizationId: otherOrg, fullName: "Pessoa de Outra Sociedade" }).returning();
  foreignPerson = person!.id;
  await db.insert(schema.socialYears).values({ organizationId: org, year: 2025, monthlyFee: 1_000, minimumWage: 151_800, duesRateBps: 200, openingBalance: 210_633 });
});
afterAll(() => f.cleanup());

const url = () => `/api/orgs/${org}/transactions`;
const post = (body: object) => f.request(url(), treasurer, { method: "POST", body });
const base = { date: "2025-03-17", description: "Devolução ao Conselho", category: "council_refund", amount: 95_895 };

test("the category decides the direction", async () => {
  const res = await post({ ...base, accountId: account });
  expect(res.status).toBe(201);
  const row = (await res.json()) as Row;
  expect(row.direction).toBe("out");

  const patched = await f.request(`${url()}/${row.id}`, treasurer, { method: "PATCH", body: { category: "donation" } });
  expect(((await patched.json()) as Row).direction).toBe("in");
});

test("lists the year's rows with the opening balance", async () => {
  await post({ ...base, date: "2024-12-31", accountId: account, description: "Fora do ano" });
  const body = (await (await f.request(`${url()}?year=2025`, treasurer)).json()) as { openingBalance: number; rows: Row[] };
  expect(body.openingBalance).toBe(210_633);
  expect(body.rows.every((r) => r.category !== undefined)).toBe(true);
  expect(body.rows.some((r) => (r as unknown as { description: string }).description === "Fora do ano")).toBe(false);
});

test("rejects an account or person from another organization", async () => {
  expect((await post({ ...base, accountId: foreignAccount })).status).toBe(400);
  expect((await post({ ...base, accountId: account, personId: foreignPerson })).status).toBe(400);
});

test("rejects zero or negative amounts", async () => {
  expect((await post({ ...base, accountId: account, amount: 0 })).status).toBe(400);
  expect((await post({ ...base, accountId: account, amount: -10 })).status).toBe(400);
});

test("delete hides the row but keeps it in the database and the audit log", async () => {
  const { id } = (await (await post({ ...base, accountId: account, description: "Lançamento errado" })).json()) as Row;
  expect((await f.request(`${url()}/${id}`, treasurer, { method: "DELETE" })).status).toBe(200);

  const list = (await (await f.request(`${url()}?year=2025`, treasurer)).json()) as { rows: Row[] };
  expect(list.rows.some((r) => r.id === id)).toBe(false);

  const [stored] = await db.select().from(schema.transactions).where(eq(schema.transactions.id, id));
  expect(stored!.deletedAt).not.toBeNull();
  const logs = await db
    .select()
    .from(schema.auditLogs)
    .where(and(eq(schema.auditLogs.entityId, id), eq(schema.auditLogs.action, "delete")));
  expect(logs.length).toBe(1);

  expect((await f.request(`${url()}/${id}`, treasurer, { method: "PATCH", body: { amount: 1 } })).status).toBe(404);
});

describe("transfers", () => {
  let cash = "";
  type Leg = { id: string; accountId: string; direction: string; amount: number; date: string; transferId: string };
  const listYear = async () =>
    ((await (await f.request(`${url()}?year=2025`, treasurer)).json()) as { rows: (Leg & { deletedAt: string | null })[] }).rows.filter((r) => r.transferId);

  beforeAll(async () => {
    const [acc] = await db.insert(schema.accounts).values({ organizationId: org, name: "Espécie", kind: "cash" }).returning();
    cash = acc!.id;
  });

  test("creates two linked legs and refuses the same account or a foreign one", async () => {
    const res = await f.request(`${url()}/transfer`, treasurer, {
      method: "POST",
      body: { date: "2025-10-05", fromAccountId: cash, toAccountId: account, amount: 5_000 },
    });
    expect(res.status).toBe(201);
    const legs = (await res.json()) as Leg[];
    expect(legs.map((l) => [l.accountId, l.direction])).toEqual([
      [cash, "out"],
      [account, "in"],
    ]);
    expect(legs[0]!.transferId).toBe(legs[1]!.transferId);

    const same = { date: "2025-10-05", fromAccountId: cash, toAccountId: cash, amount: 100 };
    expect((await f.request(`${url()}/transfer`, treasurer, { method: "POST", body: same })).status).toBe(400);
    const foreign = { date: "2025-10-05", fromAccountId: cash, toAccountId: foreignAccount, amount: 100 };
    expect((await f.request(`${url()}/transfer`, treasurer, { method: "POST", body: foreign })).status).toBe(400);
  });

  test("transfer categories cannot be used or reached through the normal routes", async () => {
    expect((await post({ ...base, accountId: account, category: "transfer_in" })).status).toBe(400);
    const [leg] = await listYear();
    const res = await f.request(`${url()}/${leg!.id}`, treasurer, { method: "PATCH", body: { category: "donation" } });
    expect(res.status).toBe(400);
  });

  test("editing amount or date on one leg updates the other; moving both to one account is refused", async () => {
    const [out, into] = await listYear();
    await f.request(`${url()}/${out!.id}`, treasurer, { method: "PATCH", body: { amount: 6_000, date: "2025-10-06" } });
    const after = await listYear();
    expect(after.map((l) => [l.amount, l.date])).toEqual([
      [6_000, "2025-10-06"],
      [6_000, "2025-10-06"],
    ]);
    const clash = await f.request(`${url()}/${out!.id}`, treasurer, { method: "PATCH", body: { accountId: into!.accountId } });
    expect(clash.status).toBe(400);
  });

  test("deleting one leg deletes both", async () => {
    const [out] = await listYear();
    expect((await f.request(`${url()}/${out!.id}`, treasurer, { method: "DELETE" })).status).toBe(200);
    expect(await listYear()).toEqual([]);
  });
});
