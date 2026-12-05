import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { historyPage } from "./history";

const historyQuery = z.object({
  entity: z.string().max(40).optional(),
  entityId: z.string().max(64).optional(),
  // Cursor "instante|id". O instante vem do banco com microssegundos (o Date do JS perderia precisão)
  // e o id desempata registros da mesma transação, que têm o mesmo instante.
  before: z
    .string()
    .regex(/^[0-9:. +-]{19,40}\|[0-9a-f-]{36}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const historyRoutes = new Hono<TenantEnv>().get("/", zValidator("query", historyQuery), async (c) =>
  c.json(await historyPage(c.var.orgId, c.req.valid("query"))),
);
