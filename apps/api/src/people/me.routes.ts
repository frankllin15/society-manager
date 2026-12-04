import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { auth } from "../platform/auth";
import { refuse } from "../platform/refusal";
import type { ResolveUserId } from "../platform/tenancy";
import { changeOwnPassword, mandatesOf, passwordStatus } from "./me";

const passwordChange = z.object({ currentPassword: z.string().max(200).optional(), newPassword: z.string().max(200) });

async function sessionOf(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) throw refuse("unauthenticated", 401);
  return session;
}

// A conta de quem entrou: em quais sociedades tem mandato e a própria senha.
export function meRoutes(resolveUserId: ResolveUserId) {
  return new Hono()
    .get("/mandates", async (c) => {
      const userId = await resolveUserId(c.req.raw);
      if (!userId) throw refuse("unauthenticated", 401);
      return c.json(await mandatesOf(userId));
    })
    .get("/password", async (c) => c.json(await passwordStatus(await sessionOf(c.req.raw))))
    .post("/password", zValidator("json", passwordChange), async (c) => {
      await changeOwnPassword(await sessionOf(c.req.raw), c.req.valid("json"));
      return c.json({ ok: true });
    });
}
