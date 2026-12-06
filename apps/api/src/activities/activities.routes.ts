import { zValidator } from "@hono/zod-validator";
import { activitySchema, attendanceSchema, meetingsSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import {
  activitiesOfYear,
  activityDetail,
  createActivity,
  removeActivity,
  setAttendance,
  setMeetings,
  updateActivity,
} from "./activities";

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const listQuery = yearQuery.extend({ personId: z.uuid().optional() });

export const activityRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", listQuery), async (c) => {
    const { year, personId } = c.req.valid("query");
    return c.json(await activitiesOfYear(c.var.orgId, year, personId));
  })

  .get("/:id", zValidator("param", idParam), async (c) =>
    c.json(await activityDetail(c.var.orgId, c.req.valid("param").id)),
  )

  .post("/", zValidator("json", activitySchema), async (c) =>
    c.json(await createActivity(c.var, c.req.valid("json")), 201),
  )

  .patch("/:id", zValidator("param", idParam), zValidator("json", activitySchema), async (c) =>
    c.json(await updateActivity(c.var, c.req.valid("param").id, c.req.valid("json"))),
  )

  .put("/:id/attendance", zValidator("param", idParam), zValidator("json", attendanceSchema), async (c) => {
    await setAttendance(c.var, c.req.valid("param").id, c.req.valid("json"));
    return c.json({ ok: true as const });
  })

  .put("/:id/meetings", zValidator("param", idParam), zValidator("json", meetingsSchema), async (c) => {
    await setMeetings(c.var, c.req.valid("param").id, c.req.valid("json"));
    return c.json({ ok: true as const });
  })

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await removeActivity(c.var, c.req.valid("param").id);
    return c.json({ ok: true });
  });
