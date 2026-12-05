import { zValidator } from "@hono/zod-validator";
import { registrationApproveSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { approveRegistration, registrationsOf, rejectRegistration, setFormLink } from "./registrations";

const idParam = z.object({ id: z.uuid() });

export const registrationRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => c.json(await registrationsOf(c.var.orgId)))

  .post("/link", async (c) => c.json({ token: (await setFormLink(c.var, true))! }, 201))

  .delete("/link", async (c) => {
    await setFormLink(c.var, false);
    return c.json({ ok: true });
  })

  .post("/:id/approve", zValidator("param", idParam), zValidator("json", registrationApproveSchema), async (c) =>
    c.json(await approveRegistration(c.var, c.req.valid("param").id, c.req.valid("json").personId)),
  )

  .post("/:id/reject", zValidator("param", idParam), async (c) => {
    await rejectRegistration(c.var, c.req.valid("param").id);
    return c.json({ ok: true });
  });
