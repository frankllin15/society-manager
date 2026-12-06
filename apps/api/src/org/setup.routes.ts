import { zValidator } from "@hono/zod-validator";
import { orgSetupSchema } from "@sm/shared";
import { Hono } from "hono";
import { clientIp, rateLimiter } from "../platform/rate-limit";
import { refuse } from "../platform/refusal";
import { createOrganization } from "./setup";

// Cadastro aberto, por IP: as tentativas (cada recusa diz se um login existe) e, à parte, as sociedades criadas,
// para que errar o login algumas vezes não gaste a cota de criação.
const attempts = rateLimiter(20, 10 * 60 * 1000);
const creations = rateLimiter(5, 60 * 60 * 1000);

export const orgSetupRoutes = new Hono().post("/org-setup", zValidator("json", orgSetupSchema), async (c) => {
  const ip = clientIp(c.req.header("x-forwarded-for"));
  if (attempts.hit(ip) || creations.blocked(ip)) throw refuse("too_many_requests", 429);
  const created = await createOrganization(c.req.valid("json"));
  creations.hit(ip);
  return c.json(created, 201);
});
