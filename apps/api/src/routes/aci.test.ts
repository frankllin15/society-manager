import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let secretary = "";
let outsider = "";
let account = "";

type Simulation = {
  date: string;
  activeMembers: number;
  contributingMembers: number;
  balance: number;
  simulations: Record<string, { memberCount: number; exactPerMember: number; perMember: number; total: number }> | null;
  payments: { id: string; status: string; total: number; transactionId: string }[];
};

const url = (path = "") => `/api/orgs/${org}/aci${path}`;
const simulate = async (date = "2025-10-15") => (await (await f.request(url(`?year=2025&date=${date}`), secretary)).json()) as Simulation;
const confirm = (basis: string, date = "2025-10-15") =>
  f.request(url("/confirm"), secretary, { method: "POST", body: { year: 2025, date, basis, accountId: account } });

beforeAll(async () => {
  org = await f.org("UMP ACI");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "first_secretary");
  outsider = await f.user(otherOrg, "president");
  const [acc] = await db.insert(schema.accounts).values({ organizationId: org, name: "Nubank", kind: "bank" }).returning();
  account = acc!.id;
  await db.insert(schema.socialYears).values({ organizationId: org, year: 2025, monthlyFee: 1_000, minimumWage: 162_100, duesRateBps: 200, openingBalance: 100_000 });

  // 3 ativos (2 pagaram algo no ano), 1 cooperador que pagou por engano não conta, 1 desligado antes da data.
  const people = await db
    .insert(schema.people)
    .values(["Ativo Pagou A", "Ativo Pagou B", "Ativo Sem Pagar", "Cooperador", "Desligado"].map((fullName) => ({ organizationId: org, fullName })))
    .returning();
  const [a, b, c, coop, gone] = people.map((p) => p.id) as [string, string, string, string, string];
  await db.insert(schema.memberships).values([
    { organizationId: org, personId: a, type: "active", enrolledAt: "2020-01-01" },
    { organizationId: org, personId: b, type: "active", enrolledAt: "2020-01-01" },
    { organizationId: org, personId: c, type: "active", enrolledAt: "2025-03-01" },
    { organizationId: org, personId: coop, type: "cooperating", enrolledAt: "2020-01-01" },
    { organizationId: org, personId: gone, type: "active", enrolledAt: "2020-01-01", leftAt: "2025-08-01" },
  ]);
  const [fee] = await db
    .insert(schema.transactions)
    .values({ organizationId: org, accountId: account, date: "2025-03-10", direction: "in", category: "monthly_fee", amount: 3_000, description: "Mensalidades" })
    .returning();
  await db.insert(schema.feeCoverages).values(
    [a, b, coop, gone].map((personId) => ({ organizationId: org, transactionId: fee!.id, personId, year: 2025, month: 3 })),
  );
});
afterAll(() => f.cleanup());

test("simulates both bases with the people active on the reference date", async () => {
  const s = await simulate();
  expect(s).toMatchObject({ activeMembers: 3, contributingMembers: 2, balance: 103_000 });
  expect(s.simulations).toEqual({
    contributors: { memberCount: 2, exactPerMember: 3_242, perMember: 3_200, total: 6_400 },
    allActive: { memberCount: 3, exactPerMember: 3_242, perMember: 3_200, total: 9_600 },
  });
  // Antes de 01/08 o desligado ainda era ativo.
  expect((await simulate("2025-07-31")).activeMembers).toBe(4);
});

test("confirming records the numbers and creates the outgoing cash entry once per year", async () => {
  const res = await confirm("contributors");
  expect(res.status).toBe(201);
  const payment = (await res.json()) as { total: number; memberCount: number; transactionId: string };
  expect(payment).toMatchObject({ total: 6_400, memberCount: 2 });

  const [tx] = await db.select().from(schema.transactions).where(eq(schema.transactions.id, payment.transactionId));
  expect(tx).toMatchObject({ direction: "out", category: "federation_dues", amount: 6_400, date: "2025-10-15" });
  expect((await simulate()).balance).toBe(103_000 - 6_400);

  expect((await confirm("allActive")).status).toBe(409);
});

test("the ACI entry cannot be changed or deleted through the cash book", async () => {
  const [payment] = (await simulate()).payments;
  const tx = `/api/orgs/${org}/transactions/${payment!.transactionId}`;
  expect((await f.request(tx, secretary, { method: "PATCH", body: { amount: 1 } })).status).toBe(400);
  // Ligar a uma verba do Conselho (auxílio para a ACI) continua permitido.
  const [grant] = await db.insert(schema.councilGrants).values({ organizationId: org, year: 2025, purpose: "Auxílio ACI", approvedAmount: 5_000 }).returning();
  expect((await f.request(tx, secretary, { method: "PATCH", body: { grantId: grant!.id } })).status).toBe(200);
  expect((await f.request(tx, secretary, { method: "DELETE" })).status).toBe(400);
});

test("undo removes the cash entry and allows confirming again with the other basis", async () => {
  const [payment] = (await simulate()).payments;
  expect((await f.request(`/api/orgs/${otherOrg}/aci/${payment!.id}/undo`, outsider, { method: "POST" })).status).toBe(404);
  expect((await f.request(url(`/${payment!.id}/undo`), secretary, { method: "POST" })).status).toBe(200);
  expect((await simulate()).balance).toBe(103_000);

  expect((await confirm("allActive")).status).toBe(201);
  const payments = (await simulate()).payments;
  expect(payments.map((p) => [p.status, p.total])).toEqual([
    ["confirmed", 9_600],
    ["undone", 6_400],
  ]);
});

test("a date outside the year or in a closed month is refused", async () => {
  const [payment] = (await simulate()).payments;
  await f.request(url(`/${payment!.id}/undo`), secretary, { method: "POST" });
  expect((await confirm("allActive", "2026-01-10")).status).toBe(400);
  await f.request(`/api/orgs/${org}/closings`, secretary, { method: "POST", body: { year: 2025, month: 11 } });
  expect((await confirm("allActive", "2025-11-20")).status).toBe(409);
});

test("an informed total is paid and recorded next to the calculated numbers", async () => {
  const body = { year: 2025, date: "2025-10-15", basis: "allActive", accountId: account };
  expect((await f.request(url("/confirm"), secretary, { method: "POST", body: { ...body, informedTotal: 0 } })).status).toBe(400);

  const res = await f.request(url("/confirm"), secretary, { method: "POST", body: { ...body, informedTotal: 9_700 } });
  expect(res.status).toBe(201);
  const payment = (await res.json()) as { total: number; memberCount: number; perMember: number; transactionId: string };
  expect(payment).toMatchObject({ total: 9_700, memberCount: 3, perMember: 3_200 });

  const [tx] = await db.select().from(schema.transactions).where(eq(schema.transactions.id, payment.transactionId));
  expect(tx!.amount).toBe(9_700);
  expect(tx!.description).toContain("valor informado R$");
  expect(tx!.description).toContain("calculado: 3 sócios");
});
