import { zValidator } from "@hono/zod-validator";
import { grantSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { createGrant, grantsOfYear, removeGrant, updateGrant } from "./grants";

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const grantRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) =>
    c.json(await grantsOfYear(c.var.orgId, c.req.valid("query").year)),
  )

  .post("/", zValidator("json", grantSchema), async (c) => c.json(await createGrant(c.var, c.req.valid("json")), 201))

  .patch("/:id", zValidator("param", idParam), zValidator("json", grantSchema), async (c) =>
    c.json(await updateGrant(c.var, c.req.valid("param").id, c.req.valid("json"))),
  )

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await removeGrant(c.var, c.req.valid("param").id);
    return c.json({ ok: true });
  });
