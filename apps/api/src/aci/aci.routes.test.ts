import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { eq } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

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
  payments: { id: string; status: string; total: number; entryId: string }[];
};

const url = (path = "") => `/api/orgs/${org}/aci${path}`;
const simulate = async (date = "2025-10-15") =>
  (await (await f.request(url(`?year=2025&date=${date}`), secretary)).json()) as Simulation;
const confirm = (basis: string, date = "2025-10-15") =>
  f.request(url("/confirm"), secretary, { method: "POST", body: { year: 2025, date, basis, accountId: account } });

beforeAll(async () => {
  org = await f.org("UMP ACI");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "first_secretary");
  outsider = await f.user(otherOrg, "president");
  account = (await f.account(org, { name: "Nubank" })).id;
  await f.yearParams(org, 2025, { minimumWage: 162_100, openingBalance: 100_000 });

  // 3 ativos (2 pagaram algo no ano), 1 cooperador que pagou por engano não conta, 1 desligado antes da data.
  const member = async (name: string, membership: { type: "active" | "cooperating"; since: string; leftAt?: string }) =>
    (await f.person(org, name, { membership })).id;
  const a = await member("Ativo Pagou A", { type: "active", since: "2020-01-01" });
  const b = await member("Ativo Pagou B", { type: "active", since: "2020-01-01" });
  await member("Ativo Sem Pagar", { type: "active", since: "2025-03-01" });
  const coop = await member("Cooperador", { type: "cooperating", since: "2020-01-01" });
  const gone = await member("Desligado", { type: "active", since: "2020-01-01", leftAt: "2025-08-01" });
  const fee = await f.entry(org, {
    accountId: account,
    date: "2025-03-10",
    category: "monthly_fee",
    amount: 3_000,
    description: "Mensalidades",
  });
  await db
    .insert(schema.feeCoverages)
    .values(
      [a, b, coop, gone].map((personId) => ({ organizationId: org, entryId: fee.id, personId, year: 2025, month: 3 })),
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
  const payment = (await res.json()) as { total: number; memberCount: number; entryId: string };
  expect(payment).toMatchObject({ total: 6_400, memberCount: 2 });

  const [tx] = await db.select().from(schema.entries).where(eq(schema.entries.id, payment.entryId));
  expect(tx).toMatchObject({ direction: "out", category: "federation_dues", amount: 6_400, date: "2025-10-15" });
  expect((await simulate()).balance).toBe(103_000 - 6_400);

  expect((await confirm("allActive")).status).toBe(409);
});

test("the ACI entry cannot be changed or deleted through the cash book", async () => {
  const [payment] = (await simulate()).payments;
  const tx = `/api/orgs/${org}/entries/${payment!.entryId}`;
  expect((await f.request(tx, secretary, { method: "PATCH", body: { amount: 1 } })).status).toBe(400);
  // Ligar a uma verba do Conselho (auxílio para a ACI) continua permitido.
  const [grant] = await db
    .insert(schema.councilGrants)
    .values({ organizationId: org, year: 2025, purpose: "Auxílio ACI", approvedAmount: 5_000 })
    .returning();
  expect((await f.request(tx, secretary, { method: "PATCH", body: { grantId: grant!.id } })).status).toBe(200);
  expect((await f.request(tx, secretary, { method: "DELETE" })).status).toBe(400);
});

test("undo removes the cash entry and allows confirming again with the other basis", async () => {
  const [payment] = (await simulate()).payments;
  expect((await f.request(`/api/orgs/${otherOrg}/aci/${payment!.id}/undo`, outsider, { method: "POST" })).status).toBe(
    404,
  );
  // Dividida no Caixa (parte verba, parte caixa): desfazer a ACI leva as duas partes.
  const split = await f.request(`/api/orgs/${org}/entries/${payment!.entryId}/split`, secretary, {
    method: "POST",
    body: { parts: [{ amount: 4_000 }, { amount: payment!.total - 4_000 }] },
  });
  expect(split.status).toBe(201);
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
  expect(
    (await f.request(url("/confirm"), secretary, { method: "POST", body: { ...body, informedTotal: 0 } })).status,
  ).toBe(400);

  const res = await f.request(url("/confirm"), secretary, { method: "POST", body: { ...body, informedTotal: 9_700 } });
  expect(res.status).toBe(201);
  const payment = (await res.json()) as { total: number; memberCount: number; perMember: number; entryId: string };
  expect(payment).toMatchObject({ total: 9_700, memberCount: 3, perMember: 3_200 });

  const [tx] = await db.select().from(schema.entries).where(eq(schema.entries.id, payment.entryId));
  expect(tx!.amount).toBe(9_700);
  expect(tx!.description).toContain("valor informado R$");
  expect(tx!.description).toContain("calculado: 3 sócios");
});
