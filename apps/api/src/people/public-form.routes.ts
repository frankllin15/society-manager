import { zValidator } from "@hono/zod-validator";
import { registrationSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import { clientIp, rateLimiter } from "../platform/rate-limit";
import { refuse } from "../platform/refusal";
import { formOrganization, submitForm } from "./public-form";

const tokenParam = z.object({ token: z.string().min(20).max(100) });
const formLimit = rateLimiter(10, 10 * 60 * 1000);

export const publicFormRoutes = new Hono()
  .get("/forms/:token", zValidator("param", tokenParam), async (c) =>
    c.json({ organizationName: (await formOrganization(c.req.valid("param").token)).name }),
  )

  .post("/forms/:token", zValidator("param", tokenParam), zValidator("json", registrationSchema), async (c) => {
    if (formLimit.hit(clientIp(c.req.header("x-forwarded-for")))) throw refuse("too_many_requests", 429);
    await submitForm(c.req.valid("param").token, c.req.valid("json"));
    return c.json({ ok: true }, 201);
  });
