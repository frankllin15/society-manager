import { zValidator } from "@hono/zod-validator";
import { customCategorySchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import {
  createCustomCategory,
  listCustomCategories,
  removeCustomCategory,
  renameCustomCategory,
} from "./custom-categories";

const idParam = z.object({ id: z.uuid() });

export const customCategoryRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => c.json(await listCustomCategories(c.var.orgId)))
  .post("/", zValidator("json", customCategorySchema), async (c) =>
    c.json(await createCustomCategory(c.var, c.req.valid("json")), 201),
  )
  .patch(
    "/:id",
    zValidator("param", idParam),
    zValidator("json", customCategorySchema.pick({ name: true })),
    async (c) => c.json(await renameCustomCategory(c.var, c.req.valid("param").id, c.req.valid("json").name)),
  )
  .delete("/:id", zValidator("param", idParam), async (c) => {
    await removeCustomCategory(c.var, c.req.valid("param").id);
    return c.json({ ok: true });
  });
