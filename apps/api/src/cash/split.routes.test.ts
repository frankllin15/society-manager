import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { eq } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";
import { storage } from "./storage";

const f = createFixture();
let org = "";
let treasurer = "";
let account = "";
let grant = "";
let camp = "";
let food = "";

type Row = { id: string; amount: number; grantId: string | null; activityId: string | null; description: string };
const url = (path: string) => `/api/orgs/${org}${path}`;

beforeAll(async () => {
  org = await f.org("Org");
  treasurer = await f.user(org, "treasurer");
  account = (await f.account(org, { name: "Nubank" })).id;
  const [g] = await db
    .insert(schema.councilGrants)
    .values({ organizationId: org, year: 2026, purpose: "Acampamento", approvedAmount: 300_000 })
    .returning();
  grant = g!.id;
  const [a] = await db
    .insert(schema.activities)
    .values({ organizationId: org, title: "Acampamento", startDate: "2026-04-30" })
    .returning();
  camp = a!.id;
  const res = await f.request(url("/entries"), treasurer, {
    method: "POST",
    body: {
      date: "2026-04-30",
      description: "Alimentação",
      category: "purchase",
      amount: 140_000,
      accountId: account,
      activityId: camp,
    },
  });
  food = ((await res.json()) as Row).id;
  const form = new FormData();
  form.set("entryId", food);
  form.set("file", new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "nota.pdf", { type: "application/pdf" }));
  await f.app.request(url("/attachments"), { method: "POST", body: form, headers: { "x-test-user": treasurer } });
});
afterAll(async () => {
  for (const a of await db.select().from(schema.attachments).where(eq(schema.attachments.organizationId, org)))
    await storage.delete(a.ref);
  await f.cleanup();
});

const split = (id: string, parts: object[]) =>
  f.request(url(`/entries/${id}/split`), treasurer, { method: "POST", body: { parts } });

test("the parts must add up to the original amount", async () => {
  expect((await split(food, [{ amount: 90_000, grantId: grant }, { amount: 40_000 }])).status).toBe(400);
});

test("splitting keeps date, activity and receipt in every part and links only the grant part", async () => {
  const res = await split(food, [{ amount: 90_000, grantId: grant }, { amount: 50_000 }]);
  expect(res.status).toBe(201);
  const [first, second] = (await res.json()) as Row[];
  expect(first).toMatchObject({
    id: food,
    amount: 90_000,
    grantId: grant,
    activityId: camp,
    description: "Alimentação (parte 1 de 2)",
  });
  expect(second).toMatchObject({
    amount: 50_000,
    grantId: null,
    activityId: camp,
    description: "Alimentação (parte 2 de 2)",
  });

  const files = await db.select().from(schema.attachments).where(eq(schema.attachments.organizationId, org));
  expect(files.map((a) => a.entryId).sort()).toEqual([food, second!.id].sort());
  expect(new Set(files.map((a) => a.ref)).size).toBe(1);

  // Remover o comprovante de uma parte não apaga o arquivo da outra.
  const fromFirst = files.find((a) => a.entryId === food)!;
  await f.request(url(`/attachments/${fromFirst.id}`), treasurer, { method: "DELETE" });
  expect(await storage.get(fromFirst.ref)).not.toBeNull();
});

test("the activity shows where the money came from", async () => {
  await f.request(url("/entries"), treasurer, {
    method: "POST",
    body: {
      date: "2026-04-30",
      description: "Inscrições",
      category: "registration",
      amount: 30_000,
      accountId: account,
      activityId: camp,
    },
  });
  const detail = (await (await f.request(url(`/activities/${camp}`), treasurer)).json()) as {
    funding: Record<string, number>;
  };
  expect(detail.funding).toEqual({
    expenses: 140_000,
    paidByGrant: 90_000,
    paidByOwnIncome: 30_000,
    paidBySocietyCash: 20_000,
    ownLeftover: 0,
    grantLeftover: -90_000,
  });
});

test("transfers, monthly fees and closed months cannot be split", async () => {
  const cash = await f.account(org, { name: "Espécie", kind: "cash" });
  const legs = (await (
    await f.request(url("/entries/transfer"), treasurer, {
      method: "POST",
      body: { date: "2026-05-02", fromAccountId: cash.id, toAccountId: account, amount: 1_000 },
    })
  ).json()) as Row[];
  expect((await split(legs[0]!.id, [{ amount: 500 }, { amount: 500 }])).status).toBe(400);

  await f.request(url("/closings"), treasurer, { method: "POST", body: { year: 2026, month: 4 } });
  expect((await split(food, [{ amount: 45_000 }, { amount: 45_000 }])).status).toBe(409);
});
