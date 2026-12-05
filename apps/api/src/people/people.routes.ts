import { zValidator } from "@hono/zod-validator";
import { membershipChangeSchema, membershipLeaveSchema, personDonationSchema, personSchema } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import {
  changeMembership,
  createPerson,
  donationsOf,
  importPeople,
  leaveMembership,
  listPeople,
  personDetail,
  removePerson,
  saveDonations,
  updatePerson,
} from "./people";

const idParam = z.object({ id: z.uuid() });
const createSchema = personSchema.extend({ membership: membershipChangeSchema.optional() });
const importSchema = z.object({ people: z.array(createSchema).min(1).max(500) });
const donationParam = idParam.extend({ year: z.coerce.number().int().min(2000).max(2100) });

export const peopleRoutes = new Hono<TenantEnv>()
  .post("/import", zValidator("json", importSchema), async (c) =>
    c.json(await importPeople(c.var, c.req.valid("json").people), 201),
  )

  .get("/", async (c) => c.json(await listPeople(c.var.orgId)))

  .get("/:id", zValidator("param", idParam), async (c) =>
    c.json(await personDetail(c.var.orgId, c.req.valid("param").id)),
  )

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await removePerson(c.var, c.req.valid("param").id);
    return c.json({ ok: true as const });
  })

  .post("/", zValidator("json", createSchema), async (c) => c.json(await createPerson(c.var, c.req.valid("json")), 201))

  .patch("/:id", zValidator("param", idParam), zValidator("json", personSchema.partial()), async (c) =>
    c.json(await updatePerson(c.var, c.req.valid("param").id, c.req.valid("json"))),
  )

  .post("/:id/memberships", zValidator("param", idParam), zValidator("json", membershipChangeSchema), async (c) =>
    c.json(await changeMembership(c.var, c.req.valid("param").id, c.req.valid("json")), 201),
  )

  .post("/:id/memberships/leave", zValidator("param", idParam), zValidator("json", membershipLeaveSchema), async (c) =>
    c.json(await leaveMembership(c.var, c.req.valid("param").id, c.req.valid("json").date)),
  )

  .get("/:id/donations/:year", zValidator("param", donationParam), async (c) => {
    const { id, year } = c.req.valid("param");
    return c.json(await donationsOf(c.var.orgId, id, year));
  })

  .put(
    "/:id/donations/:year",
    zValidator("param", donationParam),
    zValidator("json", personDonationSchema),
    async (c) => {
      const { id, year } = c.req.valid("param");
      return c.json(await saveDonations(c.var, id, year, c.req.valid("json")));
    },
  );
