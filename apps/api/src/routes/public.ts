import { schema } from "@sm/db";
import { registrationSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";

// Rotas sem login. Só a ficha cadastral, acessada pelo segredo do link.
const tokenParam = z.object({ token: z.string().min(20).max(100) });
const maxPending = 200;

// shortcut: limite por IP em memória (perde ao reiniciar e não vale entre instâncias); trocar por Redis se houver mais de uma API.
const recent = new Map<string, number[]>();
function tooManyRequests(ip: string, now = Date.now()) {
  const window = 10 * 60 * 1000;
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < window);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > 10;
}

async function orgByToken(token: string) {
  const [org] = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.registrationToken, token));
  return org;
}

export const publicRoutes = new Hono()
  .get("/forms/:token", zValidator("param", tokenParam), async (c) => {
    const org = await orgByToken(c.req.valid("param").token);
    return org ? c.json({ organizationName: org.name }) : c.json({ error: "form_closed" }, 404);
  })

  .post("/forms/:token", zValidator("param", tokenParam), zValidator("json", registrationSchema), async (c) => {
    // Atrás do nginx o IP real é o último da lista X-Forwarded-For (os anteriores vêm do cliente).
    const ip = c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
    if (tooManyRequests(ip)) return c.json({ error: "too_many_requests" }, 429);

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
