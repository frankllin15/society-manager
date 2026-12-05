import { zValidator } from "@hono/zod-validator";
import { registrationSchema } from "@sm/shared";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { refuse } from "../platform/refusal";
import type { ResolveUserId } from "../platform/tenancy";
import { type MemberUser, memberOrganizations, memberPortal, memberUser, requestProfileUpdate } from "./member";

type MemberEnv = { Variables: { user: MemberUser } };
const orgParam = z.object({ orgId: z.uuid() });

export function memberRoutes(resolveUserId: ResolveUserId) {
  const requireUser = createMiddleware<MemberEnv>(async (c, next) => {
    const userId = await resolveUserId(c.req.raw);
    if (!userId) throw refuse("unauthenticated", 401);
    c.set("user", await memberUser(userId));
    await next();
  });

  return new Hono<MemberEnv>()
    .use(requireUser)
    .get("/", async (c) => c.json(await memberOrganizations(c.var.user)))

    .get("/:orgId", zValidator("param", orgParam), async (c) =>
      c.json(await memberPortal(c.var.user, c.req.valid("param").orgId)),
    )

    .post("/:orgId/profile", zValidator("param", orgParam), zValidator("json", registrationSchema), async (c) => {
      await requestProfileUpdate(c.var.user, c.req.valid("param").orgId, c.req.valid("json"));
      return c.json({ ok: true }, 201);
    });
}
