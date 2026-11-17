import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq, like } from "drizzle-orm";
import { db } from "../db";
import { createFixture } from "../test-fixture";

const f = createFixture();
const tag = crypto.randomUUID().slice(0, 8);
let org = "";
let otherOrg = "";
let member = "";
let memberUser = "";
let otherPerson = "";

const year = new Date().getFullYear();
const get = (path: string, user = memberUser) => f.request(`/api/me/member${path}`, user);

beforeAll(async () => {
  org = await f.org("UMP Sócio");
  otherOrg = await f.org("Outra");
  memberUser = `member-${tag}`;
  await db.insert(schema.authUsers).values({ id: memberUser, name: "Sócia", email: `Socia-${tag}@Test.Local` });
  const [p, o] = await db
    .insert(schema.people)
    .values([
      { organizationId: org, fullName: "Sócia Teste", email: `socia-${tag}@test.local`, phone: "(84) 90000-0000" },
      { organizationId: org, fullName: "Outro Sócio", email: `outro-${tag}@test.local` },
    ])
    .returning();
  member = p!.id;
  otherPerson = o!.id;
  await db.insert(schema.memberships).values([
    { organizationId: org, personId: member, type: "active", enrolledAt: `${year - 1}-01-01` },
    { organizationId: org, personId: otherPerson, type: "active", enrolledAt: `${year - 1}-01-01` },
  ]);
  await db.insert(schema.activities).values([
    { organizationId: org, title: "Próxima plenária", startDate: `${year + 1}-02-01` },
    { organizationId: org, title: "Plenária passada", startDate: `${year - 1}-02-01` },
  ]);
});
afterAll(async () => {
  await f.cleanup();
  await db.delete(schema.authUsers).where(like(schema.authUsers.id, `member-${tag}%`));
});

test("the member is recognized by email, case-insensitively, and sees their society", async () => {
  const list = (await (await get("")).json()) as { organizationId: string; organizationName: string; people: { personId: string; fullName: string; membershipType: string }[] }[];
  expect(list).toEqual([{ organizationId: org, organizationName: "UMP Sócio", people: [{ personId: member, fullName: "Sócia Teste", membershipType: "active" }] }]);
});

test("the overview shows only the member's own contribution row and upcoming activities", async () => {
  const o = (await (await get(`/${org}`)).json()) as { fees: { personId: string }[]; activities: { title: string }[]; profiles: { phone: string }[] };
  expect(o.fees.map((r) => r.personId)).toEqual([member]);
  expect(o.activities.map((a) => a.title)).toEqual(["Próxima plenária"]);
  expect(o.profiles[0]!.phone).toBe("(84) 90000-0000");
});

test("a member cannot open another society nor the board routes", async () => {
  expect((await get(`/${otherOrg}`)).status).toBe(403);
  expect((await f.request(`/api/orgs/${org}/people`, memberUser)).status).toBe(403);
});

test("updating the profile creates a pending form for the board, keeping the e-mail on file", async () => {
  const res = await f.request(`/api/me/member/${org}/profile`, memberUser, {
    method: "POST",
    body: { fullName: "Sócia Teste", email: "outro@exemplo.com", birthDate: "2000-05-10", consent: true },
  });
  expect(res.status).toBe(201);
  const [request] = await db.select().from(schema.registrationRequests).where(eq(schema.registrationRequests.organizationId, org));
  expect(request).toMatchObject({ status: "pending", payload: expect.objectContaining({ birthDate: "2000-05-10", email: `socia-${tag}@test.local` }) });
});

test("someone without a matching person sees nothing", async () => {
  const stranger = `member-${tag}-x`;
  await db.insert(schema.authUsers).values({ id: stranger, name: "x", email: `ninguem-${tag}@test.local` });
  expect(await (await get("", stranger)).json()).toEqual([]);
});
