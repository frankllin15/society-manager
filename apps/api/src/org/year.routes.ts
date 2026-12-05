import { zValidator } from "@hono/zod-validator";
import { socialYearSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { saveSocialYear, socialYears } from "./year";

const yearParam = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const socialYearRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => c.json(await socialYears(c.var.orgId)))
  .put("/:year", zValidator("param", yearParam), zValidator("json", socialYearSchema), async (c) =>
    c.json(await saveSocialYear(c.var, c.req.valid("param").year, c.req.valid("json"))),
  );
