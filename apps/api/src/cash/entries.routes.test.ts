import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { and, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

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
  account = (await f.account(org, { name: "Nubank" })).id;
  foreignAccount = (await f.account(otherOrg, { name: "Alheia" })).id;
  foreignPerson = (await f.person(otherOrg, "Pessoa de Outra Sociedade")).id;
  await f.yearParams(org, 2025, { openingBalance: 210_633 });
});
afterAll(() => f.cleanup());

const url = () => `/api/orgs/${org}/entries`;
const post = (body: object) => f.request(url(), treasurer, { method: "POST", body });
const base = { date: "2025-03-17", description: "Devolução ao Conselho", category: "council_refund", amount: 95_895 };

test("the category decides the direction, and a change of category never flips it", async () => {
  const res = await post({ ...base, accountId: account });
  expect(res.status).toBe(201);
  const row = (await res.json()) as Row;
  expect(row.direction).toBe("out");

  const flip = await f.request(`${url()}/${row.id}`, treasurer, { method: "PATCH", body: { category: "donation" } });
  expect(flip.status).toBe(400);
  const same = await f.request(`${url()}/${row.id}`, treasurer, { method: "PATCH", body: { category: "purchase" } });
  expect(((await same.json()) as Row).direction).toBe("out");
});

test("lists the year's rows with the opening balance", async () => {
  await post({ ...base, date: "2024-12-31", accountId: account, description: "Fora do ano" });
  const body = (await (await f.request(`${url()}?year=2025`, treasurer)).json()) as {
    openingBalance: number;
    rows: Row[];
  };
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

  const [stored] = await db.select().from(schema.entries).where(eq(schema.entries.id, id));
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
    (
      (await (await f.request(`${url()}?year=2025`, treasurer)).json()) as {
        rows: (Leg & { deletedAt: string | null })[];
      }
    ).rows.filter((r) => r.transferId);

  beforeAll(async () => {
    cash = (await f.account(org, { name: "Espécie", kind: "cash" })).id;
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
    const clash = await f.request(`${url()}/${out!.id}`, treasurer, {
      method: "PATCH",
      body: { accountId: into!.accountId },
    });
    expect(clash.status).toBe(400);
  });

  test("deleting one leg deletes both", async () => {
    const [out] = await listYear();
    expect((await f.request(`${url()}/${out!.id}`, treasurer, { method: "DELETE" })).status).toBe(200);
    expect(await listYear()).toEqual([]);
  });
});

test("bulk edit links several entries at once, and one refusal changes none", async () => {
  const make = async (description: string, category = "purchase") =>
    ((await (await post({ ...base, description, category, accountId: account })).json()) as Row).id;
  const a = await make("Carvão");
  const b = await make("Refrigerante");
  const [activity] = await db
    .insert(schema.activities)
    .values({ organizationId: org, title: "Churrasco", startDate: "2025-03-17" })
    .returning();
  const bulk = (body: object) => f.request(`${url()}/bulk`, treasurer, { method: "POST", body });

  expect((await bulk({ ids: [a, b], changes: { activityId: activity!.id } })).status).toBe(200);
  const linked = await db.select().from(schema.entries).where(eq(schema.entries.activityId, activity!.id));
  expect(linked.map((r) => r.id).sort()).toEqual([a, b].sort());

  // Uma saída não vira entrada: a recusa desfaz a mudança das outras.
  const income = await make("Oferta", "donation");
  expect((await bulk({ ids: [a, income], changes: { category: "donation" } })).status).toBe(400);
  const [still] = await db.select().from(schema.entries).where(eq(schema.entries.id, a));
  expect(still!.category).toBe("purchase");
});

test("a custom category sets its fixed category, and deleting it keeps the entries with the fixed one", async () => {
  const cats = `/api/orgs/${org}/custom-categories`;
  const res = await f.request(cats, treasurer, {
    method: "POST",
    body: { name: "Lanche do culto", category: "event_expense" },
  });
  expect(res.status).toBe(201);
  const custom = (await res.json()) as { id: string };
  expect(
    (await f.request(cats, treasurer, { method: "POST", body: { name: "Lanche do culto", category: "purchase" } }))
      .status,
  ).toBe(409);

  // Escolher a própria acerta a fixa; trocar a fixa depois solta a própria.
  const row = (await (
    await post({ ...base, category: "purchase", customCategoryId: custom.id, accountId: account })
  ).json()) as Row & {
    customCategoryId: string | null;
  };
  expect([row.category, row.customCategoryId]).toEqual(["event_expense", custom.id]);
  const changed = (await (
    await f.request(`${url()}/${row.id}`, treasurer, { method: "PATCH", body: { category: "purchase" } })
  ).json()) as Row & { customCategoryId: string | null };
  expect([changed.category, changed.customCategoryId]).toEqual(["purchase", null]);

  await f.request(`${url()}/${row.id}`, treasurer, { method: "PATCH", body: { customCategoryId: custom.id } });
  expect((await f.request(`${cats}/${custom.id}`, treasurer, { method: "DELETE" })).status).toBe(200);
  const [kept] = await db.select().from(schema.entries).where(eq(schema.entries.id, row.id));
  expect([kept!.category, kept!.customCategoryId]).toEqual(["event_expense", null]);

  // Uma saída não vira entrada pela categoria própria.
  const income = (await (
    await f.request(cats, treasurer, { method: "POST", body: { name: "Oferta do culto", category: "donation" } })
  ).json()) as { id: string };
  expect(
    (await f.request(`${url()}/${row.id}`, treasurer, { method: "PATCH", body: { customCategoryId: income.id } }))
      .status,
  ).toBe(400);
});
