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

type Report = {
  organizationName: string;
  date: string;
  board: { role: string }[];
  electedBoard: { role: string }[];
  activities: { title: string; speakers: string[]; attendance: { members: number; nonMembers: number; guests: number; total: number } }[];
  statistics: { total: number; byType: Record<string, number>; bySex: Record<string, number> };
  finance: { opening: number; income: number; expense: number; closing: number };
  contributions: { feeModel: string; collected: number };
  aci: { confirmed: unknown; simulations: Record<string, { memberCount: number; total: number }> | null };
  texts: { goals: string | null; closing: string | null };
};

const report = async (date = "2026-10-15", user = secretary, o = org) =>
  f.request(`/api/orgs/${o}/reports/annual?year=2026&date=${date}`, user);

beforeAll(async () => {
  org = await f.org("UMP Relatório");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "first_secretary");
  outsider = await f.user(otherOrg, "president");
  await f.user(org, "president", 2027);

  const [account] = await db.insert(schema.accounts).values({ organizationId: org, name: "Nubank", kind: "bank" }).returning();
  await db.insert(schema.socialYears).values({ organizationId: org, year: 2026, monthlyFee: 1_000, minimumWage: 162_100, duesRateBps: 200, openingBalance: 19_640 });
  const people = await db
    .insert(schema.people)
    .values([
      { organizationId: org, fullName: "Ana Sócia", sex: "female", birthDate: "2001-10-17" },
      { organizationId: org, fullName: "Bruno Cooperador", sex: "male" },
      { organizationId: org, fullName: "Carla Entrou em Novembro", sex: "female" },
      { organizationId: org, fullName: "Visitante" },
    ])
    .returning();
  const [ana, bruno, carla, visitor] = people.map((p) => p.id) as [string, string, string, string];
  await db.insert(schema.memberships).values([
    { organizationId: org, personId: ana, type: "active", enrolledAt: "2020-01-01" },
    { organizationId: org, personId: bruno, type: "cooperating", enrolledAt: "2020-01-01" },
    { organizationId: org, personId: carla, type: "active", enrolledAt: "2026-11-01" },
  ]);
  const [plenaria] = await db
    .insert(schema.activities)
    .values([
      { organizationId: org, title: "1ª Plenária", startDate: "2026-02-28", guestsCount: 2 },
      { organizationId: org, title: "Jantar de Natal", startDate: "2026-12-05" },
    ])
    .returning();
  await db.insert(schema.activityAttendance).values([
    { organizationId: org, activityId: plenaria!.id, personId: ana, role: "speaker" },
    { organizationId: org, activityId: plenaria!.id, personId: visitor, role: "participant" },
  ]);
  await db.insert(schema.transactions).values([
    { organizationId: org, accountId: account!.id, date: "2026-02-28", direction: "out", category: "event_expense", amount: 40_000, description: "Churrasco" },
    { organizationId: org, accountId: account!.id, date: "2026-03-10", direction: "in", category: "council_grant", amount: 50_000, description: "Verba" },
    { organizationId: org, accountId: account!.id, date: "2026-12-01", direction: "out", category: "purchase", amount: 9_999, description: "Depois do corte" },
  ]);
});
afterAll(() => f.cleanup());

test("everything is computed on the cut-off date", async () => {
  const r = (await (await report()).json()) as Report;
  expect(r.organizationName).toBe("UMP Relatório");
  expect(r.board.map((b) => b.role)).toEqual(["first_secretary"]);
  expect(r.electedBoard.map((b) => b.role)).toEqual(["president"]);

  expect(r.activities.map((a) => a.title)).toEqual(["1ª Plenária"]);
  expect(r.activities[0]).toMatchObject({ speakers: ["Ana Sócia"], attendance: { members: 1, nonMembers: 1, guests: 2, total: 4 } });

  expect(r.statistics).toMatchObject({ total: 2, byType: { active: 1, cooperating: 1 }, bySex: { female: 1, male: 1 } });
  expect(r.finance).toMatchObject({ opening: 19_640, income: 50_000, expense: 40_000, closing: 29_640 });
  expect(r.aci.confirmed).toBeNull();
  expect(r.aci.simulations?.allActive).toMatchObject({ memberCount: 1, total: 3_200 });
});

test("a later cut-off date includes later activities, members and entries", async () => {
  const r = (await (await report("2026-12-31")).json()) as Report;
  expect(r.activities).toHaveLength(2);
  expect(r.statistics.total).toBe(3);
  expect(r.finance.expense).toBe(49_999);
});

test("free texts are saved per year and come back in the report", async () => {
  const res = await f.request(`/api/orgs/${org}/reports/annual/2026/texts`, secretary, {
    method: "PUT",
    body: { goals: "Viver para a Glória de Deus", closing: "" },
  });
  expect(res.status).toBe(200);
  const r = (await (await report()).json()) as Report;
  expect(r.texts).toEqual({ goals: "Viver para a Glória de Deus", closing: null });
});

test("another society cannot read the report", async () => {
  expect((await report("2026-10-15", outsider, org)).status).toBe(403);
});

test("council grants show their execution up to the cut-off date", async () => {
  const [grant] = await db.insert(schema.councilGrants).values({ organizationId: org, year: 2026, purpose: "Eventos", approvedAmount: 300_000 }).returning();
  const [account] = await db.select().from(schema.accounts).where(eq(schema.accounts.organizationId, org));
  await db.insert(schema.transactions).values([
    { organizationId: org, accountId: account!.id, date: "2026-04-01", direction: "in", category: "council_grant", amount: 100_000, description: "Verba", grantId: grant!.id },
    { organizationId: org, accountId: account!.id, date: "2026-11-20", direction: "out", category: "purchase", amount: 30_000, description: "Depois do corte", grantId: grant!.id },
  ]);
  const r = (await (await report()).json()) as Report & { grants: { purpose: string; execution: { received: number; spent: number; toReceive: number } }[] };
  expect(r.grants).toEqual([expect.objectContaining({ purpose: "Eventos", execution: expect.objectContaining({ received: 100_000, spent: 0, toReceive: 200_000 }) })]);
});
