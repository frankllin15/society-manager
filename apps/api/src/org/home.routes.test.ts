import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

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
  attention: {
    pendingRegistrations: number;
    overdueMembers: number;
    openMonths: number[];
    expensesWithoutReceipt: number;
    aciConfirmed: boolean;
    nextYearParamsMissing: boolean;
    openingMismatch: { saved: number; previousClosing: number } | null;
  };
};

beforeAll(async () => {
  org = await f.org("Painel");
  empty = await f.org("Nova");
  user = await f.user(org, "treasurer");
  emptyPresident = await f.user(empty, "president");
  await f.yearParams(org, year, { duesRateBps: 300, openingBalance: 10_000 });
  // Como na criação da sociedade, quem a criou já está no cadastro.
  await f.person(org, "Presidente Fundador");
  await f.person(empty, "Presidente Fundador");
  await f.person(org, "Sócio Atrasado", { membership: { type: "active", since: `${year - 1}-01-01` } });
  const [, withReceipt] = await f.entries(org, [
    { date: `${year}-02-10`, category: "donation", amount: 5_000 },
    { date: `${year}-03-10`, category: "purchase", amount: 2_000 },
    { date: `${year}-04-10`, category: "purchase", amount: 1_000 },
    { date: `${year}-05-10`, category: "purchase", amount: 9_999, deletedAt: new Date() },
  ]);
  await db.insert(schema.attachments).values({
    organizationId: org,
    entryId: withReceipt!.id,
    provider: "local",
    ref: "x",
    fileName: "nota.pdf",
    createdBy: user,
  });
  await db.insert(schema.monthClosings).values({ organizationId: org, year, month: 1, closedBy: user });
  await db.insert(schema.registrationRequests).values([
    { organizationId: org, payload: {} },
    { organizationId: org, payload: {}, status: "rejected" },
  ]);
});
afterAll(() => f.cleanup());

const get = async (orgId: string, as = user) =>
  (await (await f.request(`/api/orgs/${orgId}/dashboard?year=${year}`, as)).json()) as Dashboard;

test("the dashboard gathers what needs attention in the year", async () => {
  const d = await get(org);
  expect(d.attention).toMatchObject({
    pendingRegistrations: 1,
    overdueMembers: 1,
    openMonths: [2, 3, 4],
    expensesWithoutReceipt: 1,
    aciConfirmed: false,
    nextYearParamsMissing: false,
    openingMismatch: null,
  });
});

test("an opening balance that is not last year's closing balance needs attention", async () => {
  const other = await f.org("Painel saldo");
  const treasurer = await f.user(other, "treasurer");
  await f.yearParams(other, year - 1, { duesRateBps: 300, openingBalance: 1_000 });
  await f.entries(other, [{ date: `${year - 1}-06-10`, category: "donation", amount: 500 }]);
  await f.yearParams(other, year, { duesRateBps: 300, openingBalance: 0 });
  const d = (await (await f.request(`/api/orgs/${other}/dashboard?year=${year}`, treasurer)).json()) as Dashboard;
  expect(d.attention.openingMismatch).toEqual({ saved: 0, previousClosing: 1_500 });
});

test("numbers ignore deleted entries and start from the opening balance", async () => {
  const d = await get(org);
  expect(d.numbers).toEqual({ balance: 12_000, income: 5_000, expense: 3_000, collected: 0 });
  expect(d.setup).toMatchObject({ hasParams: true, hasAccounts: true, hasPeople: true, hasEntries: true });
});

test("a new society sees every first step still open", async () => {
  const president = emptyPresident;
  const d = await get(empty, president);
  expect(d.setup).toEqual({
    hasParams: false,
    hasAccounts: false,
    hasPeople: false,
    hasBoard: false,
    hasEntries: false,
  });
});

test("in the current year, an entry dated in the future counts neither in the Saldo nor in income and expense", async () => {
  const thisYear = new Date().getFullYear();
  const now = await f.org("Painel hoje");
  const treasurer = await f.user(now, "treasurer");
  await f.yearParams(now, thisYear, { duesRateBps: 300, openingBalance: 10_000 });
  const later = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  await f.entries(now, [
    { date: `${thisYear}-01-01`, category: "purchase", amount: 1_000 },
    { date: later, category: "purchase", amount: 3_000 },
  ]);
  const d = (await (await f.request(`/api/orgs/${now}/dashboard?year=${thisYear}`, treasurer)).json()) as Dashboard;
  expect(d.numbers).toMatchObject({ balance: 9_000, expense: 1_000 });
});
