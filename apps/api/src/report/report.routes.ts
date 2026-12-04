import { reportTextsSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { annualReport, saveReportTexts } from "./report";

const reportQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100), date: z.iso.date().optional() });
const yearParam = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const reportRoutes = new Hono<TenantEnv>()
  .get("/annual", zValidator("query", reportQuery), async (c) => {
    const { year, date } = c.req.valid("query");
    return c.json(await annualReport(c.var.orgId, year, date));
  })

  .put("/annual/:year/texts", zValidator("param", yearParam), zValidator("json", reportTextsSchema), async (c) =>
    c.json(await saveReportTexts(c.var, c.req.valid("param").year, c.req.valid("json"))),
  );
