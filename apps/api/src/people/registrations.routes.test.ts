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
let token = "";

type Review = {
  token: string | null;
  requests: { id: string; status: string; payload: { fullName: string }; suggestedPerson: { id: string } | null }[];
};

const ficha = {
  fullName: "Maria Eduarda Teste",
  email: "maria@test.local",
  birthDate: "2004-05-10",
  sex: "female",
  consent: true,
};
const submit = (body: object, t = token) =>
  f.app.request(`/api/public/forms/${t}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify(body),
  });
const review = async () => (await (await f.request(`/api/orgs/${org}/registrations`, secretary)).json()) as Review;

beforeAll(async () => {
  org = await f.org("UMP Ficha");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "first_secretary");
  outsider = await f.user(otherOrg, "president");
  token = (
    (await (await f.request(`/api/orgs/${org}/registrations/link`, secretary, { method: "POST" })).json()) as {
      token: string;
    }
  ).token;
});
afterAll(() => f.cleanup());

test("anyone with the link sees the society name and can send the form without logging in", async () => {
  const info = await f.app.request(`/api/public/forms/${token}`);
  expect(await info.json()).toEqual({ organizationName: "UMP Ficha" });
  expect((await submit(ficha)).status).toBe(201);
  expect((await review()).requests.map((r) => [r.payload.fullName, r.status])).toEqual([
    ["Maria Eduarda Teste", "pending"],
  ]);
});

test("the form requires consent and rejects the bot honeypot", async () => {
  expect((await submit({ ...ficha, consent: false })).status).toBe(400);
  expect((await submit({ ...ficha, website: "http://spam" })).status).toBe(400);
});

test("approving creates the person; nothing is created before approval", async () => {
  const before = await db.select().from(schema.people).where(eq(schema.people.organizationId, org));
  expect(before).toHaveLength(0);

  const [request] = (await review()).requests;
  const res = await f.request(`/api/orgs/${org}/registrations/${request!.id}/approve`, secretary, {
    method: "POST",
    body: {},
  });
  expect(res.status).toBe(200);
  const [person] = await db.select().from(schema.people).where(eq(schema.people.organizationId, org));
  expect(person).toMatchObject({ fullName: "Maria Eduarda Teste", birthDate: "2004-05-10", sex: "female" });
  expect((await review()).requests[0]!.status).toBe("approved");
});

test("a new form from someone already registered is suggested as an update and only fills sent fields", async () => {
  await submit({ fullName: "maria eduarda teste", phone: "(84) 98888-0000", consent: true });
  const pending = (await review()).requests.find((r) => r.status === "pending")!;
  expect(pending.suggestedPerson).not.toBeNull();

  await f.request(`/api/orgs/${org}/registrations/${pending.id}/approve`, secretary, {
    method: "POST",
    body: { personId: pending.suggestedPerson!.id },
  });
  const people = await db.select().from(schema.people).where(eq(schema.people.organizationId, org));
  expect(people).toHaveLength(1);
  expect(people[0]).toMatchObject({ phone: "(84) 98888-0000", birthDate: "2004-05-10", email: "maria@test.local" });
});

test("rejected forms are kept out; disabling the link closes the form", async () => {
  await submit({ fullName: "Spam Qualquer", consent: true });
  const spam = (await review()).requests.find((r) => r.status === "pending")!;
  expect(
    (await f.request(`/api/orgs/${org}/registrations/${spam.id}/reject`, secretary, { method: "POST" })).status,
  ).toBe(200);

  await f.request(`/api/orgs/${org}/registrations/link`, secretary, { method: "DELETE" });
  expect((await f.app.request(`/api/public/forms/${token}`)).status).toBe(404);
  expect((await submit(ficha)).status).toBe(404);
});

test("another society cannot see or approve these forms", async () => {
  const [request] = (await review()).requests;
  expect((await f.request(`/api/orgs/${org}/registrations`, outsider)).status).toBe(403);
  expect(
    (
      await f.request(`/api/orgs/${otherOrg}/registrations/${request!.id}/approve`, outsider, {
        method: "POST",
        body: {},
      })
    ).status,
  ).toBe(404);
});
