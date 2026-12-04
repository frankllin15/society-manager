import { schema } from "@sm/db";
import { registrationSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../platform/db";
import { clientIp, rateLimiter } from "../platform/rate-limit";

// Ficha cadastral sem login, pelo segredo do link da sociedade.
const tokenParam = z.object({ token: z.string().min(20).max(100) });
const maxPending = 200;

const formLimit = rateLimiter(10, 10 * 60 * 1000);

async function orgByToken(token: string) {
  const [org] = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.registrationToken, token));
  return org;
}

export const publicFormRoutes = new Hono()
  .get("/forms/:token", zValidator("param", tokenParam), async (c) => {
    const org = await orgByToken(c.req.valid("param").token);
    return org ? c.json({ organizationName: org.name }) : c.json({ error: "form_closed" }, 404);
  })

  .post("/forms/:token", zValidator("param", tokenParam), zValidator("json", registrationSchema), async (c) => {
    if (formLimit.hit(clientIp(c.req.header("x-forwarded-for")))) return c.json({ error: "too_many_requests" }, 429);

    const org = await orgByToken(c.req.valid("param").token);
    if (!org) return c.json({ error: "form_closed" }, 404);

    const [{ pending } = { pending: 0 }] = await db
      .select({ pending: count() })
      .from(schema.registrationRequests)
      .where(and(eq(schema.registrationRequests.organizationId, org.id), eq(schema.registrationRequests.status, "pending")));
    if (pending >= maxPending) return c.json({ error: "too_many_requests" }, 429);

    const { consent: _consent, website: _website, ...payload } = c.req.valid("json");
    await db.insert(schema.registrationRequests).values({ organizationId: org.id, payload });
    return c.json({ ok: true }, 201);
  });
