import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { closeMonth, closingsOf, reopenMonth } from "./closings";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const monthRef = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

export const closingRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) =>
    c.json(await closingsOf(c.var.orgId, c.req.valid("query").year)),
  )

  .post("/", zValidator("json", monthRef), async (c) => {
    const { year, month } = c.req.valid("json");
    return c.json(await closeMonth(c.var, year, month), 201);
  })

  .delete("/:year/:month", zValidator("param", monthRef), async (c) => {
    const { year, month } = c.req.valid("param");
    await reopenMonth(c.var, year, month);
    return c.json({ ok: true });
  });
