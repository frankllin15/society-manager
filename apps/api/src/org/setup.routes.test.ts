import { afterAll, expect, test } from "bun:test";
import { createApp } from "../app";
import { auth } from "../platform/auth";
import { createFixture } from "../platform/test-fixture";

// O app de verdade (com sessão): o presidente entra com a senha que criou no cadastro.
const real = createApp();
const f = createFixture();
const tag = crypto.randomUUID().slice(0, 8);
afterAll(() => f.cleanup());

async function signIn(username: string, password: string) {
  const res = await auth.api.signInUsername({ body: { username, password }, asResponse: true });
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const withCookie = (cookie: string, path: string) => real.request(path, { headers: { cookie } });

// Cada teste usa o próprio IP: os limites do cadastro são por IP e valem para o processo inteiro.
const setup = (body: object, ip: string) =>
  real.request("/api/public/org-setup", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
const bodyFor = (username: string) => ({
  organizationName: `UMP Teste ${username}`,
  fullName: "Presidente Teste",
  username,
  email: "",
  password: "senha do presidente",
});
async function track(res: Response) {
  if (res.status === 201) f.track({ orgId: ((await res.json()) as { organizationId: string }).organizationId });
}

test("open org setup creates the society, the president and the password; the login cannot be reused", async () => {
  const ip = `10.1.0.${tag}`;
  const username = `pres.${tag}`;
  const body = bodyFor(username);
  expect((await setup({ ...body, password: "12345678" }, ip)).status).toBe(400);

  const res = await setup(body, ip);
  expect(res.status).toBe(201);
  const created = (await res.json()) as { organizationId: string };
  f.track({ orgId: created.organizationId });

  const login = await signIn(username, "senha do presidente");
  expect(login.status).toBe(200);
  const mandates = (await (await withCookie(login.cookie, "/api/me/mandates")).json()) as {
    role: string;
    organizationId: string;
  }[];
  expect(mandates).toEqual([expect.objectContaining({ role: "president", organizationId: created.organizationId })]);

  expect((await setup({ ...body, organizationName: `${body.organizationName} 2` }, ip)).status).toBe(409);
});

test("two simultaneous setups with the same login create one society and refuse the other", async () => {
  const body = bodyFor(`dup.${tag}`);
  const results = await Promise.all([setup(body, `10.2.0.${tag}`), setup(body, `10.3.0.${tag}`)]);
  for (const r of results) await track(r);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
});

test("refused attempts do not spend the creation quota, but too many attempts are blocked", async () => {
  const ip = `10.4.0.${tag}`;
  for (let i = 0; i < 4; i++)
    expect((await setup({ ...bodyFor(`w${i}.${tag}`), password: "12345678" }, ip)).status).toBe(400);
  for (let i = 0; i < 5; i++) {
    const res = await setup(bodyFor(`q${i}.${tag}`), ip);
    await track(res);
    expect(res.status).toBe(201);
  }
  expect((await setup(bodyFor(`q5.${tag}`), ip)).status).toBe(429);

  const other = `10.5.0.${tag}`;
  for (let i = 0; i < 20; i++)
    expect((await setup({ ...bodyFor(`x${i}.${tag}`), password: "12345678" }, other)).status).toBe(400);
  expect((await setup(bodyFor(`x20.${tag}`), other)).status).toBe(429);
});
