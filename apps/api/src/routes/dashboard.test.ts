import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
// Ano passado: todos os meses já terminaram, então o resultado não depende da data de hoje.
const year = new Date().getFullYear() - 1;
let org = "";
let empty = "";
let emptyPresident = "";
let user = "";

type Dashboard = {
  setup: Record<string, boolean>;
  numbers: { balance: number; income: number; expense: number; collected: number };
  attention: { pendingRegistrations: number; overdueMembers: number; openMonths: number[]; expensesWithoutReceipt: number; aciConfirmed: boolean; nextYearParamsMissing: boolean };
};

beforeAll(async () => {
  org = await f.org("Painel");
  empty = await f.org("Nova");
  user = await f.user(org, "treasurer");
  emptyPresident = await f.user(empty, "president");
  await db.insert(schema.socialYears).values({ organizationId: org, year, feeModel: "monthly", monthlyFee: 1_000, minimumWage: 151_800, duesRateBps: 300, openingBalance: 10_000 });
  const [account] = await db.insert(schema.accounts).values({ organizationId: org, name: "Banco", kind: "bank" }).returning();
  const [person] = await db.insert(schema.people).values({ organizationId: org, fullName: "Sócio Atrasado" }).returning();
  await db.insert(schema.memberships).values({ organizationId: org, personId: person!.id, type: "active", enrolledAt: `${year - 1}-01-01` });
  const base = { organizationId: org, accountId: account!.id, description: "x" };
  const [, withReceipt] = await db
    .insert(schema.entries)
    .values([
      { ...base, date: `${year}-02-10`, direction: "in", category: "donation", amount: 5_000 },
      { ...base, date: `${year}-03-10`, direction: "out", category: "purchase", amount: 2_000 },
      { ...base, date: `${year}-04-10`, direction: "out", category: "purchase", amount: 1_000 },
      { ...base, date: `${year}-05-10`, direction: "out", category: "purchase", amount: 9_999, deletedAt: new Date() },
    ])
    .returning();
  await db.insert(schema.attachments).values({ organizationId: org, entryId: withReceipt!.id, provider: "local", ref: "x", fileName: "nota.pdf", createdBy: user });
  await db.insert(schema.monthClosings).values({ organizationId: org, year, month: 1, closedBy: user });
  await db.insert(schema.registrationRequests).values([
    { organizationId: org, payload: {} },
    { organizationId: org, payload: {}, status: "rejected" },
  ]);
});
afterAll(() => f.cleanup());

const get = async (orgId: string, as = user) => (await (await f.request(`/api/orgs/${orgId}/dashboard?year=${year}`, as)).json()) as Dashboard;

test("the dashboard gathers what needs attention in the year", async () => {
  const d = await get(org);
  expect(d.attention).toMatchObject({
    pendingRegistrations: 1,
    overdueMembers: 1,
    openMonths: [2, 3, 4],
    expensesWithoutReceipt: 1,
    aciConfirmed: false,
    nextYearParamsMissing: false,
  });
});

test("numbers ignore deleted entries and start from the opening balance", async () => {
  const d = await get(org);
  expect(d.numbers).toEqual({ balance: 12_000, income: 5_000, expense: 3_000, collected: 0 });
  expect(d.setup).toMatchObject({ hasParams: true, hasAccounts: true, hasPeople: true, hasEntries: true });
});

test("a new society sees every first step still open", async () => {
  const president = emptyPresident;
  const d = await get(empty, president);
  expect(d.setup).toEqual({ hasParams: false, hasAccounts: false, hasPeople: false, hasBoard: false, hasEntries: false });
});

test("in the current year, an entry dated in the future counts neither in the Saldo nor in income and expense", async () => {
  const thisYear = new Date().getFullYear();
  const now = await f.org("Painel hoje");
  const treasurer = await f.user(now, "treasurer");
  await db.insert(schema.socialYears).values({ organizationId: now, year: thisYear, feeModel: "monthly", monthlyFee: 1_000, minimumWage: 151_800, duesRateBps: 300, openingBalance: 10_000 });
  const [account] = await db.insert(schema.accounts).values({ organizationId: now, name: "Banco", kind: "bank" }).returning();
  const later = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const base = { organizationId: now, accountId: account!.id, description: "x", category: "purchase" as const, direction: "out" as const };
  await db.insert(schema.entries).values([
    { ...base, date: `${thisYear}-01-01`, amount: 1_000 },
    { ...base, date: later, amount: 3_000 },
  ]);
  const d = (await (await f.request(`/api/orgs/${now}/dashboard?year=${thisYear}`, treasurer)).json()) as Dashboard;
  expect(d.numbers).toMatchObject({ balance: 9_000, expense: 1_000 });
});
