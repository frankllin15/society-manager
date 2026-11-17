import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { desc, eq, like } from "drizzle-orm";
import { createApp } from "../app";
import { auth } from "../auth";
import { db } from "../db";
import { passwordProblem, readablePassword, usernameFromName } from "../passwords";
import { createFixture } from "../test-fixture";

// O app de verdade (com sessão): login, troca de senha e o bloqueio de quem ainda precisa criar a senha.
const real = createApp();
const f = createFixture();
let org = "";
let otherOrg = "";
let secretary = "";
let outsider = "";
const tag = crypto.randomUUID().slice(0, 8);

beforeAll(async () => {
  org = await f.org("Org");
  otherOrg = await f.org("Other");
  secretary = await f.user(org, "first_secretary");
  outsider = await f.user(otherOrg, "president");
});
afterAll(() => f.cleanup());

const createPerson = async (body: object) =>
  (await (await f.request(`/api/orgs/${org}/people`, secretary, { method: "POST", body })).json()) as { id: string };
const generate = (personId: string, user = secretary, o = org) => f.request(`/api/orgs/${o}/people/${personId}/access`, user, { method: "POST" });
type Access = { username: string; password: string; expiresAt: string; reset: boolean };

async function signIn(username: string, password: string) {
  const res = await auth.api.signInUsername({ body: { username, password }, asResponse: true });
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const withCookie = (cookie: string, path: string, init: { method?: string; body?: unknown } = {}) =>
  real.request(path, {
    method: init.method ?? "GET",
    headers: { cookie, ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });

test("readable passwords, login suggestions and password rules", () => {
  expect(readablePassword()).toMatch(/^[a-z]+-[a-z]+-\d{3}$/);
  expect(usernameFromName("Ana Beatriz de Souza")).toBe("ana.souza");
  expect(usernameFromName("Ítalo")).toBe("italo");
  expect(passwordProblem("curta")).not.toBeNull();
  expect(passwordProblem("12345678")).not.toBeNull();
  expect(passwordProblem("minha senha boa")).toBeNull();
});

test("generating access gives a login and a temporary password that must be changed on first sign-in", async () => {
  const p = await createPerson({ fullName: `Rebeca Teste ${tag}` });
  const res = await generate(p.id);
  expect(res.status).toBe(200);
  const access = (await res.json()) as Access;
  expect(access.username).toMatch(/^rebeca\./);
  expect(access.reset).toBe(false);

  const login = await signIn(access.username, access.password);
  expect(login.status).toBe(200);
  expect(await (await withCookie(login.cookie, "/api/me/password")).json()).toEqual({ hasPassword: true, needsCurrent: false });
  // Antes de criar a senha, nada além da troca de senha responde.
  expect((await withCookie(login.cookie, "/api/me/mandates")).status).toBe(403);
  expect((await withCookie(login.cookie, "/api/me/password", { method: "POST", body: { newPassword: "12345678" } })).status).toBe(400);
  expect((await withCookie(login.cookie, "/api/me/password", { method: "POST", body: { newPassword: "minha senha nova" } })).status).toBe(200);
  expect((await withCookie(login.cookie, "/api/me/mandates")).status).toBe(200);

  // A senha provisória não vale mais; a nova vale. Trocar de novo pede a senha atual.
  expect((await signIn(access.username, access.password)).status).not.toBe(200);
  const again = await signIn(access.username, "minha senha nova");
  expect(again.status).toBe(200);
  expect((await withCookie(again.cookie, "/api/me/password", { method: "POST", body: { newPassword: "outra senha boa" } })).status).toBe(400);
  expect(
    (await withCookie(again.cookie, "/api/me/password", { method: "POST", body: { currentPassword: "minha senha nova", newPassword: "outra senha boa" } })).status,
  ).toBe(200);

  const detail = (await (await f.request(`/api/orgs/${org}/people/${p.id}`, secretary)).json()) as { access: { username: string; mustChangePassword: boolean; email: string | null } };
  expect(detail.access).toMatchObject({ username: access.username, mustChangePassword: false, email: null });
});

test("resetting gives a new temporary password and signs the person out", async () => {
  const p = await createPerson({ fullName: `Thiago Teste ${tag}` });
  const first = (await (await generate(p.id)).json()) as Access;
  const session = await signIn(first.username, first.password);
  const reset = (await (await generate(p.id)).json()) as Access;
  expect(reset).toMatchObject({ username: first.username, reset: true });
  expect(reset.password).not.toBe(first.password);
  expect((await withCookie(session.cookie, "/api/me/password", { method: "POST", body: { newPassword: "qualquer senha" } })).status).toBe(401);
  expect((await signIn(first.username, reset.password)).status).toBe(200);
});

test("an expired temporary password does not sign in", async () => {
  const p = await createPerson({ fullName: `Vitória Teste ${tag}` });
  const access = (await (await generate(p.id)).json()) as Access;
  const [person] = await db.select().from(schema.people).where(eq(schema.people.id, p.id));
  await db.update(schema.authUsers).set({ tempPasswordExpiresAt: new Date(Date.now() - 1000) }).where(eq(schema.authUsers.id, person!.userId!));
  expect((await signIn(access.username, access.password)).status).not.toBe(200);
});

test("access reuses the account of the same e-mail, and nobody resets their own or another society's", async () => {
  const email = `weslley-${tag}@test.local`;
  const existing = `test-${crypto.randomUUID()}`;
  await db.insert(schema.authUsers).values({ id: existing, name: "W", email });
  f.track({ userId: existing });
  const p = await createPerson({ fullName: `Weslley Teste ${tag}`, email });
  expect(((await (await generate(p.id)).json()) as Access).username).toMatch(/^weslley\./);
  const [person] = await db.select().from(schema.people).where(eq(schema.people.id, p.id));
  expect(person!.userId).toBe(existing);

  expect((await generate(p.id, outsider, otherOrg)).status).toBe(404);
  const self = await createPerson({ fullName: `Secretária ${tag}` });
  await db.update(schema.people).set({ userId: secretary }).where(eq(schema.people.id, self.id));
  expect((await generate(self.id)).status).toBe(409);
  // Cadastro duplicado, sem ligação, com o e-mail de quem pede: também é a própria senha.
  const duplicate = await createPerson({ fullName: `Secretária de novo ${tag}`, email: `${secretary}@test.local` });
  expect((await generate(duplicate.id)).status).toBe(409);
});

test("a person with access joins the board by name, without an e-mail", async () => {
  const p = await createPerson({ fullName: `Moema Teste ${tag}` });
  const noAccess = await createPerson({ fullName: `Sem Acesso ${tag}` });
  const add = (personId: string) => f.request(`/api/orgs/${org}/board`, secretary, { method: "POST", body: { personId, role: "treasurer", year: new Date().getFullYear() } });
  expect((await add(noAccess.id)).status).toBe(409);
  await generate(p.id);
  const res = await add(p.id);
  expect(res.status).toBe(201);
  expect(((await res.json()) as { invite: string }).invite).toBe("none");
});

test("an org setup link creates the society, the president and the password, once", async () => {
  const token = `setup-${crypto.randomUUID()}`;
  await db.insert(schema.orgSetupInvites).values({ token, expiresAt: new Date(Date.now() + 60_000) });
  const username = `pres.${tag}`;
  const body = { organizationName: `UMP Teste ${tag}`, fullName: "Presidente Teste", username, email: "", password: "senha do presidente" };
  expect((await real.request(`/api/public/org-setup/${token}`)).status).toBe(200);
  expect((await real.request(`/api/public/org-setup/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, password: "12345678" }) })).status).toBe(400);

  const res = await real.request(`/api/public/org-setup/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  expect(res.status).toBe(201);
  const created = (await res.json()) as { organizationId: string };
  const [user] = await db.select().from(schema.authUsers).where(eq(schema.authUsers.username, username));
  f.track({ orgId: created.organizationId, userId: user!.id });

  const login = await signIn(username, "senha do presidente");
  expect(login.status).toBe(200);
  const mandates = (await (await withCookie(login.cookie, "/api/me/mandates")).json()) as { role: string; organizationId: string }[];
  expect(mandates).toEqual([expect.objectContaining({ role: "president", organizationId: created.organizationId })]);

  expect((await real.request(`/api/public/org-setup/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, username: `${username}2` }) })).status).toBe(404);
});

test("forgot the password: after signing in by the e-mail link, a new password needs no old one", async () => {
  const email = `lorrana-${tag}@test.local`;
  const p = await createPerson({ fullName: `Lorrana Teste ${tag}`, email });
  const access = (await (await generate(p.id)).json()) as Access;
  const first = await signIn(access.username, access.password);
  await withCookie(first.cookie, "/api/me/password", { method: "POST", body: { newPassword: "senha que esqueci" } });

  // Com senha, uma sessão comum precisa da senha atual.
  const normal = await signIn(access.username, "senha que esqueci");
  expect(await (await withCookie(normal.cookie, "/api/me/password")).json()).toEqual({ hasPassword: true, needsCurrent: true });

  // Pelo link no e-mail: não precisa.
  await real.request("/api/auth/sign-in/magic-link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, callbackURL: "/" }) });
  const [verification] = await db
    .select({ identifier: schema.authVerifications.identifier })
    .from(schema.authVerifications)
    .where(like(schema.authVerifications.value, `%${email}%`))
    .orderBy(desc(schema.authVerifications.createdAt))
    .limit(1);
  const token = verification!.identifier.replace("magic-link:", "");
  const viaLink = await real.request(`/api/auth/magic-link/verify?token=${token}&callbackURL=/`);
  const cookie = viaLink.headers.getSetCookie().find((c) => c.includes("session_token"))!.split(";")[0]!;
  expect(await (await withCookie(cookie, "/api/me/password")).json()).toEqual({ hasPassword: true, needsCurrent: false });
  expect((await withCookie(cookie, "/api/me/password", { method: "POST", body: { newPassword: "senha nova lembrada" } })).status).toBe(200);
  expect((await signIn(access.username, "senha nova lembrada")).status).toBe(200);
});
