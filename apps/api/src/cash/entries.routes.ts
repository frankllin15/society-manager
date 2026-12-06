import { zValidator } from "@hono/zod-validator";
import { bulkEntrySchema, entrySchema, splitSchema, transferSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { cashYear } from "./cash-book";
import { withEntries } from "./entries";

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const entryRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => c.json(await cashYear(c.var.orgId, c.req.valid("query").year)))

  .post("/", zValidator("json", entrySchema), async (c) => {
    const row = await withEntries(c.var, (entries) => entries.create(c.req.valid("json")));
    return c.json(row, 201);
  })

  .post("/transfer", zValidator("json", transferSchema), async (c) => {
    const legs = await withEntries(c.var, (entries) => entries.transfer(c.req.valid("json")));
    return c.json(legs, 201);
  })

  .post("/:id/split", zValidator("param", idParam), zValidator("json", splitSchema), async (c) => {
    const rows = await withEntries(c.var, (entries) => entries.split(c.req.valid("param").id, c.req.valid("json")));
    return c.json(rows, 201);
  })

  // Numa transação só: se um lançamento recusar (mês fechado, origem que não deixa), nenhum muda.
  .post("/bulk", zValidator("json", bulkEntrySchema), async (c) => {
    const { ids, changes } = c.req.valid("json");
    const rows = await withEntries(c.var, async (entries) => {
      const done = [];
      for (const id of ids) done.push(await entries.update(id, changes));
      return done;
    });
    return c.json(rows);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", entrySchema.partial()), async (c) => {
    const row = await withEntries(c.var, (entries) => entries.update(c.req.valid("param").id, c.req.valid("json")));
    return c.json(row);
  })

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await withEntries(c.var, (entries) => entries.remove(c.req.valid("param").id));
    return c.json({ ok: true });
  });
