import { orgSetupSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { assertInviteOpen, createOrganization } from "./setup";

const tokenParam = z.object({ token: z.string().min(20).max(100) });

export const orgSetupRoutes = new Hono()
  .get("/org-setup/:token", zValidator("param", tokenParam), async (c) => {
    await assertInviteOpen(c.req.valid("param").token);
    return c.json({ valid: true });
  })

  .post("/org-setup/:token", zValidator("param", tokenParam), zValidator("json", orgSetupSchema), async (c) =>
    c.json(await createOrganization(c.req.valid("param").token, c.req.valid("json")), 201),
  );
