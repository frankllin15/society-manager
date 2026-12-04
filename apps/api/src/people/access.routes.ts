import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { grantAccess } from "./access";

const idParam = z.object({ id: z.uuid() });

// Montada em /people, ao lado das rotas do cadastro.
export const accessRoutes = new Hono<TenantEnv>().post("/:id/access", zValidator("param", idParam), async (c) =>
  c.json(await grantAccess(c.var, c.req.valid("param").id)),
);
