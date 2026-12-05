import { zValidator } from "@hono/zod-validator";
import { duesBases } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { aciOverview, confirmAci, undoAci } from "./aci";

const isoDate = z.iso.date();
const simulateQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100), date: isoDate.optional() });
const confirmSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  date: isoDate,
  basis: z.enum(duesBases),
  accountId: z.uuid(),
  informedTotal: z.number().int().positive().optional(),
});
const idParam = z.object({ id: z.uuid() });

export const aciRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", simulateQuery), async (c) => {
    const { year, date } = c.req.valid("query");
    return c.json(await aciOverview(c.var.orgId, year, date));
  })

  .post("/confirm", zValidator("json", confirmSchema), async (c) =>
    c.json(await confirmAci(c.var, c.req.valid("json")), 201),
  )

  .post("/:id/undo", zValidator("param", idParam), async (c) => c.json(await undoAci(c.var, c.req.valid("param").id)));
