import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { dashboard } from "./home";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const dashboardRoutes = new Hono<TenantEnv>().get("/", zValidator("query", yearQuery), async (c) =>
  c.json(await dashboard(c.var.orgId, c.req.valid("query").year)),
);
