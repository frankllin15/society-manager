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
  account = (await f.account(org, { name: "Nubank" })).id;
  member = (await f.person(org, "Sócio Teste", { membership: { type: "active", since: "2020-01-01" } })).id;
  visitor = (await f.person(org, "Visitante Teste")).id;
  foreignPerson = (await f.person(otherOrg, "De Outra Sociedade")).id;

  const res = await f.request(url(), secretary, {
    method: "POST",
    body: {
      title: "1ª Plenária e churrasco",
      startDate: "2026-02-28",
      location: "Casa de um sócio",
      emphasis: "Relacionamentos",
      description: "",
    },
  });
  expect(res.status).toBe(201);
  plenaria = ((await res.json()) as { id: string }).id;
});
afterAll(() => f.cleanup());

test("an end date before the start is refused", async () => {
  const res = await f.request(url(), secretary, {
    method: "POST",
    body: { title: "Acampamento", startDate: "2026-05-03", endDate: "2026-04-30" },
  });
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
  const list = (await (await f.request(url("?year=2026"), secretary)).json()) as {
    id: string;
    attendeesCount: number;
  }[];
  expect(list.find((a) => a.id === plenaria)?.attendeesCount).toBe(5);
  const ofMember = (await (await f.request(url(`?year=2026&personId=${member}`), secretary)).json()) as {
    id: string;
  }[];
  expect(ofMember.map((a) => a.id)).toEqual([plenaria]);
  const ofStranger = (await (await f.request(url(`?year=2026&personId=${foreignPerson}`), secretary)).json()) as {
    id: string;
  }[];
  expect(ofStranger).toEqual([]);
});

test("the Rol on the activity day marks who was a Sócio then, not who is one now", async () => {
  await f.person(org, "Sócio Novo", { membership: { type: "cooperating", since: "2026-03-10" } });
  const { memberTypes } = (await (await f.request(url(`/${plenaria}`), secretary)).json()) as {
    memberTypes: Record<string, string>;
  };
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
  const entry = {
    date: "2026-02-28",
    description: "Carnes",
    category: "event_expense",
    amount: 43_345,
    accountId: account,
  };
  expect(
    (
      await f.request(`/api/orgs/${org}/entries`, secretary, {
        method: "POST",
        body: { ...entry, activityId: plenaria },
      })
    ).status,
  ).toBe(201);
  const income = {
    ...entry,
    description: "Contribuição do churrasco",
    category: "registration",
    amount: 20_000,
    activityId: plenaria,
  };
  await f.request(`/api/orgs/${org}/entries`, secretary, { method: "POST", body: income });
  expect((await detail()).totals).toEqual({ income: 20_000, expense: 43_345, result: -23_345 });

  const [foreignActivity] = await db
    .insert(schema.activities)
    .values({ organizationId: otherOrg, title: "Alheia", startDate: "2026-01-01" })
    .returning();
  const res = await f.request(`/api/orgs/${org}/entries`, secretary, {
    method: "POST",
    body: { ...entry, activityId: foreignActivity!.id },
  });
  expect(res.status).toBe(400);
});

test("another society cannot read it; deleting keeps the cash entries but unlinks them", async () => {
  expect((await f.request(`/api/orgs/${otherOrg}/activities/${plenaria}`, outsider)).status).toBe(404);
  const ids = (await detail()).entries.map((t) => t.id);
  expect((await f.request(url(`/${plenaria}`), secretary, { method: "DELETE" })).status).toBe(200);
  const [tx] = await db.select().from(schema.entries).where(eq(schema.entries.id, ids[0]!));
  expect(tx).toMatchObject({ activityId: null, deletedAt: null });
});

test("a recurring activity records how many came to each weekly meeting that already happened", async () => {
  const res = await f.request(url(), secretary, {
    method: "POST",
    body: { title: "Culto jovem", startDate: "2026-01-10", startTime: "19:30", recurring: true },
  });
  const { id } = (await res.json()) as { id: string };
  const put = (meetings: { date: string; attendees: number }[]) =>
    f.request(url(`/${id}/meetings`), secretary, { method: "PUT", body: { meetings } });

  // 11/01 é domingo: não é dia de encontro.
  expect((await put([{ date: "2026-01-11", attendees: 20 }])).status).toBe(400);
  expect(
    (
      await put([
        { date: "2026-01-10", attendees: 20 },
        { date: "2026-01-17", attendees: 25 },
      ])
    ).status,
  ).toBe(200);
  const d = (await (await f.request(url(`/${id}`), secretary)).json()) as { meetings: unknown[]; startTime: string };
  expect(d.startTime).toBe("19:30");
  expect(d.meetings).toEqual([
    { date: "2026-01-10", attendees: 20 },
    { date: "2026-01-17", attendees: 25 },
  ]);
  const list = (await (await f.request(url("?year=2026"), secretary)).json()) as {
    id: string;
    meetings: { count: number; average: number } | null;
  }[];
  expect(list.find((a) => a.id === id)?.meetings).toEqual({ count: 2, average: 23 });
});
