import { afterAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { auth } from "../platform/auth";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

// O app de verdade (com sessão): o presidente entra com a senha que criou no link.
const real = createApp();
const f = createFixture();
const tag = crypto.randomUUID().slice(0, 8);
afterAll(() => f.cleanup());

async function signIn(username: string, password: string) {
  const res = await auth.api.signInUsername({ body: { username, password }, asResponse: true });
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const withCookie = (cookie: string, path: string) => real.request(path, { headers: { cookie } });

test("an org setup link creates the society, the president and the password, once", async () => {
  const token = `setup-${crypto.randomUUID()}`;
  await db.insert(schema.orgSetupInvites).values({ token, expiresAt: new Date(Date.now() + 60_000) });
  const username = `pres.${tag}`;
  const body = {
    organizationName: `UMP Teste ${tag}`,
    fullName: "Presidente Teste",
    username,
    email: "",
    password: "senha do presidente",
  };
  expect((await real.request(`/api/public/org-setup/${token}`)).status).toBe(200);
  expect(
    (
      await real.request(`/api/public/org-setup/${token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, password: "12345678" }),
      })
    ).status,
  ).toBe(400);

  const res = await real.request(`/api/public/org-setup/${token}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(201);
  const created = (await res.json()) as { organizationId: string };
  const [user] = await db.select().from(schema.authUsers).where(eq(schema.authUsers.username, username));
  f.track({ orgId: created.organizationId, userId: user!.id });

  const login = await signIn(username, "senha do presidente");
  expect(login.status).toBe(200);
  const mandates = (await (await withCookie(login.cookie, "/api/me/mandates")).json()) as {
    role: string;
    organizationId: string;
  }[];
  expect(mandates).toEqual([expect.objectContaining({ role: "president", organizationId: created.organizationId })]);

  expect(
    (
      await real.request(`/api/public/org-setup/${token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, username: `${username}2` }),
      })
    ).status,
  ).toBe(404);
});
