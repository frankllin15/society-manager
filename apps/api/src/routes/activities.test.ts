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
let member = "";
let visitor = "";
let foreignPerson = "";
let plenaria = "";

type Detail = {
  title: string;
  guestsCount: number;
  attendees: { personId: string; role: string; membershipType: string | null }[];
  entries: { id: string }[];
  totals: { income: number; expense: number; result: number };
};

const url = (path = "") => `/api/orgs/${org}/activities${path}`;
const detail = async (id = plenaria) => (await (await f.request(url(`/${id}`), secretary)).json()) as Detail;

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "first_secretary");
  outsider = await f.user(otherOrg, "president");
  const [acc] = await db.insert(schema.accounts).values({ organizationId: org, name: "Nubank", kind: "bank" }).returning();
  account = acc!.id;
  const [m, v] = await db
    .insert(schema.people)
    .values([
      { organizationId: org, fullName: "Sócio Teste" },
      { organizationId: org, fullName: "Visitante Teste" },
    ])
    .returning();
  member = m!.id;
  visitor = v!.id;
  await db.insert(schema.memberships).values({ organizationId: org, personId: member, type: "active", enrolledAt: "2020-01-01" });
  const [fp] = await db.insert(schema.people).values({ organizationId: otherOrg, fullName: "De Outra Sociedade" }).returning();
  foreignPerson = fp!.id;

  const res = await f.request(url(), secretary, {
    method: "POST",
    body: { title: "1ª Plenária e churrasco", startDate: "2026-02-28", location: "Casa de um sócio", emphasis: "Relacionamentos", description: "" },
  });
  expect(res.status).toBe(201);
  plenaria = ((await res.json()) as { id: string }).id;
});
afterAll(() => f.cleanup());

test("an end date before the start is refused", async () => {
  const res = await f.request(url(), secretary, { method: "POST", body: { title: "Acampamento", startDate: "2026-05-03", endDate: "2026-04-30" } });
  expect(res.status).toBe(400);
});

test("attendance records members and non-members, with role and status on the day, plus guests", async () => {
  const res = await f.request(url(`/${plenaria}/attendance`), secretary, {
    method: "PUT",
    body: {
      attendees: [
        { personId: member, role: "speaker" },
        { personId: visitor, role: "participant" },
      ],
      guestsCount: 3,
    },
  });
  expect(res.status).toBe(200);
  const d = await detail();
  expect(d.guestsCount).toBe(3);
  expect(d.attendees.map((a) => [a.role, a.membershipType])).toEqual([
    ["speaker", "active"],
    ["participant", null],
  ]);
  const list = (await (await f.request(url("?year=2026"), secretary)).json()) as { id: string; attendeesCount: number }[];
  expect(list.find((a) => a.id === plenaria)?.attendeesCount).toBe(5);
  const ofMember = (await (await f.request(url(`?year=2026&personId=${member}`), secretary)).json()) as { id: string }[];
  expect(ofMember.map((a) => a.id)).toEqual([plenaria]);
  const ofStranger = (await (await f.request(url(`?year=2026&personId=${foreignPerson}`), secretary)).json()) as { id: string }[];
  expect(ofStranger).toEqual([]);
});

test("the Rol on the activity day marks who was a Sócio then, not who is one now", async () => {
  const [late] = await db.insert(schema.people).values({ organizationId: org, fullName: "Sócio Novo" }).returning();
  await db.insert(schema.memberships).values({ organizationId: org, personId: late!.id, type: "cooperating", enrolledAt: "2026-03-10" });
  const { memberTypes } = (await (await f.request(url(`/${plenaria}`), secretary)).json()) as { memberTypes: Record<string, string> };
  expect(memberTypes).toEqual({ [member]: "active" });
});

test("attendance refuses people from another society", async () => {
  const res = await f.request(url(`/${plenaria}/attendance`), secretary, {
    method: "PUT",
    body: { attendees: [{ personId: foreignPerson, role: "participant" }], guestsCount: 0 },
  });
  expect(res.status).toBe(400);
});

test("cash entries linked to the activity show up with its result; foreign activity ids are refused", async () => {
  const entry = { date: "2026-02-28", description: "Carnes", category: "event_expense", amount: 43_345, accountId: account };
  expect((await f.request(`/api/orgs/${org}/entries`, secretary, { method: "POST", body: { ...entry, activityId: plenaria } })).status).toBe(201);
  const income = { ...entry, description: "Contribuição do churrasco", category: "registration", amount: 20_000, activityId: plenaria };
  await f.request(`/api/orgs/${org}/entries`, secretary, { method: "POST", body: income });
  expect((await detail()).totals).toEqual({ income: 20_000, expense: 43_345, result: -23_345 });

  const [foreignActivity] = await db.insert(schema.activities).values({ organizationId: otherOrg, title: "Alheia", startDate: "2026-01-01" }).returning();
  const res = await f.request(`/api/orgs/${org}/entries`, secretary, { method: "POST", body: { ...entry, activityId: foreignActivity!.id } });
  expect(res.status).toBe(400);
});

test("another society cannot read it; deleting keeps the cash entries but unlinks them", async () => {
  expect((await f.request(`/api/orgs/${otherOrg}/activities/${plenaria}`, outsider)).status).toBe(404);
  const ids = (await detail()).entries.map((t) => t.id);
  expect((await f.request(url(`/${plenaria}`), secretary, { method: "DELETE" })).status).toBe(200);
  const [tx] = await db.select().from(schema.entries).where(eq(schema.entries.id, ids[0]!));
  expect(tx).toMatchObject({ activityId: null, deletedAt: null });
});
