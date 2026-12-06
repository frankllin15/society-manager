import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import type { MembershipStatus } from "@sm/shared";
import { eq } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let secretary = "";
let outsider = "";

type Person = { id: string; fullName: string; email: string | null };
type Membership = { id: string; type: string; enrolledAt: string; leftAt: string | null };

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "first_secretary");
  outsider = await f.user(otherOrg, "president");
});
afterAll(() => f.cleanup());

const createPerson = async (body: object) => {
  const res = await f.request(`/api/orgs/${org}/people`, secretary, { method: "POST", body });
  expect(res.status).toBe(201);
  return (await res.json()) as Person;
};
const detail = async (id: string) =>
  (await (await f.request(`/api/orgs/${org}/people/${id}`, secretary)).json()) as Person & {
    memberships: Membership[];
  };

test("creates a member with an initial membership and lists the current one", async () => {
  const p = await createPerson({
    fullName: "Débora Silva de Santana",
    email: "",
    sex: "female",
    education: "high_school",
    membership: { type: "active", date: "2022-06-19" },
  });
  expect(p.email).toBeNull();

  const list = (await (await f.request(`/api/orgs/${org}/people`, secretary)).json()) as (Person & {
    status: MembershipStatus;
  })[];
  expect(list.find((x) => x.id === p.id)?.status).toEqual({ kind: "active", since: "2022-06-19", until: null });
});

test("a departure set for a later date keeps the person active until then, in the list and the record", async () => {
  const p = await createPerson({ fullName: "Saída Marcada", membership: { type: "active", date: "2020-03-01" } });
  const leave = await f.request(`/api/orgs/${org}/people/${p.id}/memberships/leave`, secretary, {
    method: "POST",
    body: { date: "2999-01-01" },
  });
  expect(leave.status).toBe(200);
  const expected: MembershipStatus = { kind: "active", since: "2020-03-01", until: "2999-01-01" };
  const list = (await (await f.request(`/api/orgs/${org}/people`, secretary)).json()) as (Person & {
    status: MembershipStatus;
  })[];
  expect(list.find((x) => x.id === p.id)?.status).toEqual(expected);
  expect(((await detail(p.id)) as unknown as { status: MembershipStatus }).status).toEqual(expected);
});

test("changing type closes the old membership on the change date and keeps the history", async () => {
  const p = await createPerson({ fullName: "Hércules Teixeira", membership: { type: "active", date: "2021-02-20" } });
  const change = await f.request(`/api/orgs/${org}/people/${p.id}/memberships`, secretary, {
    method: "POST",
    body: { type: "cooperating", date: "2025-11-01" },
  });
  expect(change.status).toBe(201);

  const { memberships } = await detail(p.id);
  expect(memberships.map((m) => [m.type, m.enrolledAt, m.leftAt])).toEqual([
    ["active", "2021-02-20", "2025-11-01"],
    ["cooperating", "2025-11-01", null],
  ]);
});

test("a change on the start day corrects the type instead of creating a zero-day period", async () => {
  const p = await createPerson({ fullName: "Correção de Tipo", membership: { type: "active", date: "2026-02-28" } });
  await f.request(`/api/orgs/${org}/people/${p.id}/memberships`, secretary, {
    method: "POST",
    body: { type: "cooperating", date: "2026-02-28" },
  });
  const { memberships } = await detail(p.id);
  expect(memberships.map((m) => [m.type, m.enrolledAt, m.leftAt])).toEqual([["cooperating", "2026-02-28", null]]);
});

test("rejects a change to the same type and a date before the current membership", async () => {
  const p = await createPerson({ fullName: "Lucas Gomes", membership: { type: "active", date: "2024-03-09" } });
  const url = `/api/orgs/${org}/people/${p.id}/memberships`;
  expect(
    (await f.request(url, secretary, { method: "POST", body: { type: "active", date: "2025-01-01" } })).status,
  ).toBe(409);
  expect(
    (await f.request(url, secretary, { method: "POST", body: { type: "cooperating", date: "2024-01-01" } })).status,
  ).toBe(409);
});

test("leaving closes the open membership; a non-member can join later", async () => {
  const p = await createPerson({ fullName: "Guilherme Branco", membership: { type: "active", date: "2023-01-01" } });
  const leave = await f.request(`/api/orgs/${org}/people/${p.id}/memberships/leave`, secretary, {
    method: "POST",
    body: { date: "2026-08-07" },
  });
  expect(leave.status).toBe(200);
  expect(((await leave.json()) as Membership).leftAt).toBe("2026-08-07");

  const again = await f.request(`/api/orgs/${org}/people/${p.id}/memberships/leave`, secretary, {
    method: "POST",
    body: { date: "2026-09-01" },
  });
  expect(again.status).toBe(404);
});

test("non-members can be registered for activities", async () => {
  const p = await createPerson({ fullName: "Visitante da Igreja" });
  expect((await detail(p.id)).memberships).toEqual([]);
});

test("another organization's board cannot read or edit these people", async () => {
  const p = await createPerson({ fullName: "Sócio Protegido" });
  expect((await f.request(`/api/orgs/${org}/people/${p.id}`, outsider)).status).toBe(403);
  const viaOwnOrg = await f.request(`/api/orgs/${otherOrg}/people/${p.id}`, outsider, {
    method: "PATCH",
    body: { fullName: "Hackeado" },
  });
  expect(viaOwnOrg.status).toBe(404);
  expect((await detail(p.id)).fullName).toBe("Sócio Protegido");
});

test("import creates people with memberships and completes, never duplicates, names already registered", async () => {
  await createPerson({ fullName: "Débora Silva de Santana Importada" });
  const founder = await createPerson({ fullName: "Fundador Importado", phone: "(84) 90000-0000" });
  const res = await f.request(`/api/orgs/${org}/people/import`, secretary, {
    method: "POST",
    body: {
      people: [
        { fullName: "debora silva de santana importada" },
        {
          fullName: "fundador importado",
          phone: "(84) 91111-1111",
          sex: "male",
          membership: { type: "active", date: "2016-02-10" },
        },
        { fullName: "Novo Sócio Importado", sex: "male", membership: { type: "active", date: "2023-02-25" } },
        { fullName: "Visitante Importado" },
      ],
    },
  });
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({
    created: ["Novo Sócio Importado", "Visitante Importado"],
    updated: ["fundador importado"],
    skipped: ["debora silva de santana importada"],
  });

  const list = (await (await f.request(`/api/orgs/${org}/people`, secretary)).json()) as (Person & {
    status: MembershipStatus;
  })[];
  expect(list.find((p) => p.fullName === "Novo Sócio Importado")?.status.since).toBe("2023-02-25");
  // Quem criou a sociedade entra como "Não sócio": a importação arrola e só preenche o que estava em branco.
  const updated = await detail(founder.id);
  expect(updated.memberships.map((m) => m.enrolledAt)).toEqual(["2016-02-10"]);
  expect(updated).toMatchObject({ phone: "(84) 90000-0000", sex: "male" });
});

test("import is all or nothing: one invalid row rejects the whole file", async () => {
  const res = await f.request(`/api/orgs/${org}/people/import`, secretary, {
    method: "POST",
    body: { people: [{ fullName: "Válido Da Silva" }, { fullName: "X" }] },
  });
  expect(res.status).toBe(400);
  const list = (await (await f.request(`/api/orgs/${org}/people`, secretary)).json()) as Person[];
  expect(list.some((p) => p.fullName === "Válido Da Silva")).toBe(false);
});

test("keeps the form fields: address, profession, church data, children count and donor registries", async () => {
  const p = await createPerson({
    fullName: "Natália Pinheiro Barros",
    address: "Rua das Flores, 10 - Natal",
    profession: "Enfermeira",
    hasChildren: true,
    childrenCount: 2,
    church: "Igreja Presbiteriana de Natal",
    churchRole: "Professora da EBD",
    umpRole: "Secretária de música",
    churchOfficer: null,
    registeredDonor: ["blood", "organs"],
  });
  const d = (await detail(p.id)) as unknown as Record<string, unknown>;
  expect(d).toMatchObject({
    address: "Rua das Flores, 10 - Natal",
    profession: "Enfermeira",
    childrenCount: 2,
    umpRole: "Secretária de música",
    registeredDonor: ["blood", "organs"],
  });
  const bad = await f.request(`/api/orgs/${org}/people`, secretary, {
    method: "POST",
    body: { fullName: "Fulano de Tal", registeredDonor: ["kidney"] },
  });
  expect(bad.status).toBe(400);
});

test("donations are kept per year, replaced on save and private to the society", async () => {
  const p = await createPerson({ fullName: "Ítalo Reis Dantas" });
  const url = (year: number, o = org) => `/api/orgs/${o}/people/${p.id}/donations/${year}`;
  expect(await (await f.request(url(2026), secretary)).json()).toEqual({ year: 2026, items: [], other: null });

  const save = (body: object) => f.request(url(2026), secretary, { method: "PUT", body });
  expect((await save({ items: ["blood", "food", "blood"], other: "Brinquedos" })).status).toBe(200);
  expect((await save({ items: ["hair"], other: "" })).status).toBe(200);
  expect(await (await f.request(url(2026), secretary)).json()).toEqual({ year: 2026, items: ["hair"], other: null });
  expect(await (await f.request(url(2025), secretary)).json()).toEqual({ year: 2025, items: [], other: null });

  expect((await save({ items: ["gold"] })).status).toBe(400);
  expect((await f.request(url(2026, otherOrg), outsider)).status).toBe(404);
});

test("removing a person: only without money in the Caixa, and what is only theirs goes along", async () => {
  const dup = await createPerson({ fullName: "Pessoa Duplicada", membership: { type: "active", date: "2026-01-01" } });
  await f.request(`/api/orgs/${org}/people/${dup.id}/donations/2026`, secretary, {
    method: "PUT",
    body: { items: ["food"] },
  });
  expect((await f.request(`/api/orgs/${org}/people/${dup.id}`, outsider, { method: "DELETE" })).status).toBe(403);
  expect((await f.request(`/api/orgs/${org}/people/${dup.id}`, secretary, { method: "DELETE" })).status).toBe(200);
  expect((await f.request(`/api/orgs/${org}/people/${dup.id}`, secretary)).status).toBe(404);

  const payer = await createPerson({ fullName: "Pessoa Com Lançamento" });
  const tx = await f.entry(org, { date: "2026-03-01", description: "Oferta", personId: payer.id });
  const res = await f.request(`/api/orgs/${org}/people/${payer.id}`, secretary, { method: "DELETE" });
  expect(res.status).toBe(409);
  expect(((await res.json()) as { error: string }).error).toBe("person_has_money");

  // Depois de excluir o lançamento no Caixa, o cadastro pode ser removido; o lançamento excluído perde a ligação.
  await db.update(schema.entries).set({ deletedAt: new Date() }).where(eq(schema.entries.id, tx.id));
  expect((await f.request(`/api/orgs/${org}/people/${payer.id}`, secretary, { method: "DELETE" })).status).toBe(200);
  const [kept] = await db.select().from(schema.entries).where(eq(schema.entries.id, tx.id));
  expect(kept).toMatchObject({ personId: null });
});
