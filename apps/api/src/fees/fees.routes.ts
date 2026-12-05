import { zValidator } from "@hono/zod-validator";
import { feePaymentSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { feeOverview, feePayment, payFees } from "./fees";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const monthlyFeeRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) =>
    c.json(await feeOverview(c.var.orgId, c.req.valid("query").year)),
  )

  .get("/payments/:id", zValidator("param", z.object({ id: z.uuid() })), async (c) =>
    c.json(await feePayment(c.var.orgId, c.req.valid("param").id)),
  )

  .post("/", zValidator("json", feePaymentSchema), async (c) => c.json(await payFees(c.var, c.req.valid("json")), 201));
