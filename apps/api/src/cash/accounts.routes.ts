import { zValidator } from "@hono/zod-validator";
import { accountPatchSchema, accountSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { createAccount, listAccounts, updateAccount } from "./accounts";

const idParam = z.object({ id: z.uuid() });

export const accountRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => c.json(await listAccounts(c.var.orgId)))
  .post("/", zValidator("json", accountSchema), async (c) =>
    c.json(await createAccount(c.var, c.req.valid("json")), 201),
  )
  .patch("/:id", zValidator("param", idParam), zValidator("json", accountPatchSchema), async (c) =>
    c.json(await updateAccount(c.var, c.req.valid("param").id, c.req.valid("json"))),
  );
