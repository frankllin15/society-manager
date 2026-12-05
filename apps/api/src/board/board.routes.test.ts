import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { eq, ilike, sql } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture, currentYear } from "../platform/test-fixture";

const f = createFixture();
const tag = crypto.randomUUID().slice(0, 8);
const invited = (name: string) => `board-${tag}-${name}@test.local`;
let org = "";
let otherOrg = "";
let president = "";
let secretary = "";

type Member = { id: string; email: string; role: string; year: number; invite?: string };

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  president = await f.user(org, "president");
  secretary = await f.user(org, "first_secretary");
});
afterAll(async () => {
  await f.cleanup();
  await db.delete(schema.authUsers).where(ilike(schema.authUsers.email, `board-${tag}-%`));
});

const url = (o = org) => `/api/orgs/${o}/board`;
const add = (user: string, body: object, o = org) => f.request(url(o), user, { method: "POST", body });

test("president adds someone who never logged in, for this year or the next", async () => {
  const res = await add(president, {
    email: ` ${invited("bianca").toUpperCase()} `,
    role: "treasurer",
    year: currentYear + 1,
  });
  expect(res.status).toBe(201);
  expect(((await res.json()) as Member).invite).toBe("logged");

  const [user] = await db
    .select()
    .from(schema.authUsers)
    .where(eq(schema.authUsers.email, invited("bianca")));
  expect(user).toBeDefined();

  const list = (await (await f.request(`${url()}?year=${currentYear + 1}`, secretary)).json()) as Member[];
  expect(list.map((m) => [m.email, m.role])).toEqual([[invited("bianca"), "treasurer"]]);
});

test("an account created with capitals is found by its e-mail, not duplicated", async () => {
  const id = crypto.randomUUID();
  await db.insert(schema.authUsers).values({ id, name: "Eva", email: invited("Eva").replace("board-", "Board-") });
  const res = await add(president, { email: invited("eva"), role: "first_secretary", year: currentYear + 1 });
  expect(res.status).toBe(201);
  expect(((await res.json()) as Member & { userId: string }).userId).toBe(id);
  expect(
    await db
      .select()
      .from(schema.authUsers)
      .where(sql`lower(${schema.authUsers.email}) = ${invited("eva")}`),
  ).toHaveLength(1);
});

test("the same person cannot get two roles in the same year", async () => {
  await add(president, { email: invited("gustavo"), role: "vice_president", year: currentYear });
  expect((await add(president, { email: invited("gustavo"), role: "treasurer", year: currentYear })).status).toBe(409);
});

test("a role has one holder per year", async () => {
  const year = currentYear + 1;
  expect((await add(president, { email: invited("clara"), role: "president", year })).status).toBe(201);
  const second = await add(president, { email: invited("davi"), role: "president", year });
  expect(second.status).toBe(409);
  expect(((await second.json()) as { error: string }).error).toBe("role_taken");
});

test("any board member manages the board, but only for this year or the next", async () => {
  expect((await add(secretary, { email: invited("x"), role: "second_secretary", year: currentYear })).status).toBe(201);
  expect((await add(president, { email: invited("y"), role: "treasurer", year: currentYear - 1 })).status).toBe(400);
});

test("nobody can remove their own mandate, but can remove others", async () => {
  const board = (await (await f.request(`${url()}?year=${currentYear}`, president)).json()) as (Member & {
    userId: string;
  })[];
  const own = board.find((m) => m.userId === president)!;
  expect((await f.request(`${url()}/${own.id}`, president, { method: "DELETE" })).status).toBe(409);

  const other = board.find((m) => m.email === invited("gustavo"))!;
  expect((await f.request(`${url()}/${other.id}`, president, { method: "DELETE" })).status).toBe(200);
});

test("a president of another organization cannot touch this board", async () => {
  const outsider = await f.user(otherOrg, "president");
  const board = (await (await f.request(`${url()}?year=${currentYear}`, president)).json()) as Member[];
  const target = board[0]!;
  expect((await f.request(`${url(otherOrg)}/${target.id}`, outsider, { method: "DELETE" })).status).toBe(404);
});

test("any board member changes a role, their own included, only in the current or elected year", async () => {
  const mandates = (await (await f.request(`${url()}?year=${currentYear}`, secretary)).json()) as (Member & {
    userId: string;
  })[];
  const own = mandates.find((m) => m.userId === secretary)!;
  const change = (id: string, role: string, user = secretary, o = org) =>
    f.request(`${url(o)}/${id}`, user, { method: "PATCH", body: { role } });

  expect((await change(own.id, "vice_president")).status).toBe(200);
  const presidentMandate = mandates.find((m) => m.userId === president)!;
  expect((await change(presidentMandate.id, "second_secretary")).status).toBe(409);
  expect((await change(presidentMandate.id, "treasurer")).status).toBe(200);
  const after = (await (await f.request(`${url()}?year=${currentYear}`, president)).json()) as (Member & {
    userId: string;
  })[];
  expect(after.find((m) => m.userId === secretary)!.role).toBe("vice_president");
  expect(after.find((m) => m.userId === president)!.role).toBe("treasurer");

  expect((await change(own.id, "king")).status).toBe(400);
  const outsider = await f.user(otherOrg, "president");
  expect((await change(own.id, "treasurer", outsider, otherOrg)).status).toBe(404);

  const [old] = await db
    .insert(schema.mandates)
    .values({ organizationId: org, userId: president, role: "treasurer", year: currentYear - 1 })
    .returning();
  expect((await change(old!.id, "president")).status).toBe(400);
});

test("a past year's board cannot be removed", async () => {
  const [old] = await db
    .insert(schema.mandates)
    .values({ organizationId: org, userId: secretary, role: "treasurer", year: currentYear - 2 })
    .returning();
  expect((await f.request(`${url()}/${old!.id}`, president, { method: "DELETE" })).status).toBe(400);
  expect(await db.select().from(schema.mandates).where(eq(schema.mandates.id, old!.id))).toHaveLength(1);
});
