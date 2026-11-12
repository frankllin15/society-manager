import { schema } from "@sm/db";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
let org = "";
let treasurer = "";
let account = "";
let israel = "";
let ingrid = "";
let cooperator = "";

type Grid = {
  cutoffMonth: number;
  collected: number;
  summary: Record<string, number>;
  rows: { personId: string; activeMonths: number[]; paid: Record<string, string>; due: number; paidDue: number; engagement: string | null }[];
};

beforeAll(async () => {
  org = await f.org("Org");
  treasurer = await f.user(org, "treasurer");
  const [acc] = await db.insert(schema.accounts).values({ organizationId: org, name: "Nubank", kind: "bank" }).returning();
  account = acc!.id;
  const people = await db
    .insert(schema.people)
    .values([
      { organizationId: org, fullName: "Israel Rangel" },
      { organizationId: org, fullName: "Ingrid Rangel" },
      { organizationId: org, fullName: "Cooperador Teste" },
    ])
    .returning();
  [israel, ingrid, cooperator] = people.map((p) => p.id) as [string, string, string];
  await db.insert(schema.memberships).values([
    { organizationId: org, personId: israel, type: "active", enrolledAt: "2020-01-01" },
    { organizationId: org, personId: ingrid, type: "active", enrolledAt: "2025-03-01" },
    { organizationId: org, personId: cooperator, type: "cooperating", enrolledAt: "2020-01-01" },
  ]);
});
afterAll(() => f.cleanup());

const url = () => `/api/orgs/${org}/monthly-fees`;
const pay = (body: object) => f.request(url(), treasurer, { method: "POST", body: { date: "2025-03-13", accountId: account, year: 2025, ...body } });
const grid = async () => (await (await f.request(`${url()}?year=2025`, treasurer)).json()) as Grid;

test("a couple's payment covers both people and creates one cash entry", async () => {
  const res = await pay({
    amount: 2_000,
    coverages: [
      { personId: israel, months: [3, 4] },
      { personId: ingrid, months: [3, 4] },
    ],
  });
  expect(res.status).toBe(201);
  const tx = (await res.json()) as { id: string; category: string; personId: string | null };
  expect(tx.category).toBe("monthly_fee");
  expect(tx.personId).toBeNull();

  const g = await grid();
  expect(g.cutoffMonth).toBe(12);
  expect(g.collected).toBe(2_000);
  const row = g.rows.find((r) => r.personId === ingrid)!;
  expect(row.activeMonths[0]).toBe(3);
  expect(row.paid["3"]).toBe(tx.id);
});

test("the same month cannot be paid twice", async () => {
  const res = await pay({ amount: 1_000, coverages: [{ personId: israel, months: [4, 5] }] });
  expect(res.status).toBe(409);
  expect(((await res.json()) as { error: string; details: string[] }).details).toEqual(["Israel Rangel (abr)"]);
});

test("a cooperating member or a month before joining is refused", async () => {
  const coop = await pay({ amount: 500, coverages: [{ personId: cooperator, months: [1] }] });
  expect(coop.status).toBe(409);
  expect(((await coop.json()) as { error: string }).error).toBe("fee_not_active");
  expect((await pay({ amount: 500, coverages: [{ personId: ingrid, months: [2] }] })).status).toBe(409);
});

test("engagement bands and the cooperating member stays out of the grid", async () => {
  await pay({ amount: 8_000, coverages: [{ personId: israel, months: [1, 2, 5, 6, 7, 8, 9, 10] }] });
  const g = await grid();
  expect(g.rows.some((r) => r.personId === cooperator)).toBe(false);
  expect(g.rows.find((r) => r.personId === israel)).toMatchObject({ due: 12, paidDue: 10, engagement: "regular" });
  expect(g.rows.find((r) => r.personId === ingrid)).toMatchObject({ due: 10, paidDue: 2, engagement: "partial" });
  expect(g.summary).toMatchObject({ regular: 1, partial: 1 });
});

test("monthly fees cannot be created or recategorized through the cash book", async () => {
  const body = { date: "2025-05-01", description: "x", category: "monthly_fee", amount: 500, accountId: account };
  expect((await f.request(`/api/orgs/${org}/transactions`, treasurer, { method: "POST", body })).status).toBe(400);
});

test("deleting the payment in the cash book frees its months", async () => {
  const res = await pay({ amount: 1_000, coverages: [{ personId: israel, months: [11, 12] }] });
  const { id } = (await res.json()) as { id: string };
  const patch = await f.request(`/api/orgs/${org}/transactions/${id}`, treasurer, { method: "PATCH", body: { category: "donation" } });
  expect(patch.status).toBe(400);

  await f.request(`/api/orgs/${org}/transactions/${id}`, treasurer, { method: "DELETE" });
  const row = (await grid()).rows.find((r) => r.personId === israel)!;
  expect(row.paid["11"]).toBeUndefined();
  expect((await pay({ amount: 1_000, coverages: [{ personId: israel, months: [11] }] })).status).toBe(201);
});

describe("fee models", () => {
  const setModel = (year: number, feeModel: string) =>
    f.request(`/api/orgs/${org}/social-years/${year}`, treasurer, {
      method: "PUT",
      body: { feeModel, monthlyFee: 1_000, minimumWage: 162_100, duesRateBps: 200, openingBalance: 0 },
    });
  const grid2024 = async () => (await (await f.request(`${url()}?year=2024`, treasurer)).json()) as Grid & { feeModel: string; annualFee: number };
  const pay2024 = (body: object) => f.request(url(), treasurer, { method: "POST", body: { date: "2024-04-10", accountId: account, year: 2024, ...body } });

  test("annual: one payment per member per year, suggested at the dues per member", async () => {
    expect((await setModel(2024, "annual")).status).toBe(200);
    const g = await grid2024();
    expect(g.feeModel).toBe("annual");
    expect(g.annualFee).toBe(3_200);
    expect(g.rows.find((r) => r.personId === israel)).toMatchObject({ due: 1, paidDue: 0, engagement: "none" });

    expect((await pay2024({ amount: 3_200, coverages: [{ personId: israel, months: [4] }] })).status).toBe(409);
    expect((await pay2024({ amount: 3_200, coverages: [{ personId: israel, months: [0] }] })).status).toBe(201);
    expect((await pay2024({ amount: 3_200, coverages: [{ personId: israel, months: [0] }] })).status).toBe(409);
    expect((await grid2024()).rows.find((r) => r.personId === israel)).toMatchObject({ due: 1, paidDue: 1, engagement: "full" });
  });

  test("none: no one owes anything and payments are refused", async () => {
    await setModel(2023, "none");
    const g = (await (await f.request(`${url()}?year=2023`, treasurer)).json()) as Grid;
    expect(g.rows).toEqual([]);
    const res = await pay2024({ year: 2023, amount: 1_000, coverages: [{ personId: ingrid, months: [0] }] });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("fees_disabled");
  });

  test("the model of a year with payments cannot change until they are undone", async () => {
    const res = await setModel(2024, "monthly");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "fee_model_has_payments", count: 1 });
    // Mudar outros parâmetros sem trocar o modelo continua valendo.
    expect((await setModel(2024, "annual")).status).toBe(200);
  });
});

describe("a payment covering two years", () => {
  let paymentId = "";
  const grid2026 = async () => (await (await f.request(`${url()}?year=2026`, treasurer)).json()) as Grid;

  test("December and January in the same PIX mark both grids and split the collected amount", async () => {
    const before = (await grid()).collected;
    const res = await pay({
      date: "2026-01-05",
      year: 2026,
      amount: 2_000,
      coverages: [
        { personId: israel, months: [1] },
        { personId: israel, year: 2025, months: [12] },
      ],
    });
    expect(res.status).toBe(201);
    const tx = (await res.json()) as { id: string; description: string; personId: string };
    paymentId = tx.id;
    expect(tx.description).toBe("Mensalidade Israel Rangel (dez/2025, jan/2026)");
    expect(tx.personId).toBe(israel);

    const g25 = await grid();
    expect(g25.rows.find((r) => r.personId === israel)!.paid["12"]).toBe(tx.id);
    expect(g25.collected - before).toBe(1_000);
    const g26 = await grid2026();
    expect(g26.rows.find((r) => r.personId === israel)!.paid["1"]).toBe(tx.id);
    expect(g26.collected).toBe(1_000);
  });

  test("a month already paid in the other year is refused, labeled with its year", async () => {
    const res = await pay({ date: "2026-01-06", year: 2026, amount: 1_000, coverages: [{ personId: israel, year: 2025, months: [12] }, { personId: israel, months: [2] }] });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { details: string[] }).details).toEqual(["Israel Rangel (dez/2025)"]);
  });

  test("the payment detail lists every period, and undoing it frees both years", async () => {
    const detail = (await (await f.request(`${url()}/payments/${paymentId}`, treasurer)).json()) as { amount: number; accountName: string; coverages: unknown[] };
    expect(detail).toMatchObject({ amount: 2_000, accountName: "Nubank" });
    expect(detail.coverages).toEqual([
      { fullName: "Israel Rangel", year: 2025, month: 12 },
      { fullName: "Israel Rangel", year: 2026, month: 1 },
    ]);

    expect((await f.request(`/api/orgs/${org}/transactions/${paymentId}`, treasurer, { method: "DELETE" })).status).toBe(200);
    expect((await f.request(`${url()}/payments/${paymentId}`, treasurer)).status).toBe(404);
    expect((await grid()).rows.find((r) => r.personId === israel)!.paid["12"]).toBeUndefined();
    expect((await grid2026()).rows.find((r) => r.personId === israel)!.paid["1"]).toBeUndefined();
  });
});
