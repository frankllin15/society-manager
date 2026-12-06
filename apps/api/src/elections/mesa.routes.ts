import { zValidator } from "@hono/zod-validator";
import {
  electionCreateSchema,
  electionOfficeSchema,
  electionUpdateSchema,
  electionVoterUpdateSchema,
} from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { TenantEnv } from "../platform/tenancy";
import { electionStream } from "./live";
import {
  acclaimOffice,
  addOffice,
  addVoter,
  boardLaunchPreview,
  closeNominations,
  closeRound,
  createElection,
  elect,
  electionDetail,
  electionEvents,
  electionId,
  electionVoters,
  includeCandidate,
  launchToBoard,
  listElections,
  openNominations,
  openRound,
  removeElection,
  removeOffice,
  removeVoter,
  resetOffice,
  setCandidacy,
  syncElectionVoters,
  updateElection,
  updateOffice,
  updateVoter,
} from "./mesa";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const idParam = z.object({ id: z.uuid() });
const officeParam = z.object({ id: z.uuid(), officeId: z.uuid() });
const voterParam = z.object({ id: z.uuid(), voterId: z.uuid() });
const roundParam = z.object({ id: z.uuid(), roundId: z.uuid() });
const voterBody = z.object({ voterId: z.uuid() });
// Na decisão da Mesa, o critério usado (ex.: mais tempo de sócio) vai para o relatório.
const electBody = voterBody.extend({ note: z.string().trim().max(200).optional() });
const done = { ok: true } as const;

export const electionRoutes = new Hono<TenantEnv>()
  // ---------- Eleições ----------
  .get("/", async (c) => c.json(await listElections(c.var.orgId)))

  .post("/", zValidator("json", electionCreateSchema), async (c) =>
    c.json({ id: await createElection(c.var, c.req.valid("json")) }, 201),
  )

  .get("/:id", zValidator("param", idParam), async (c) =>
    c.json(await electionDetail(c.var.orgId, c.req.valid("param").id)),
  )

  .patch("/:id", zValidator("param", idParam), zValidator("json", electionUpdateSchema), async (c) =>
    c.json(await updateElection(c.var, c.req.valid("param").id, c.req.valid("json"))),
  )

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await removeElection(c.var, c.req.valid("param").id);
    return c.json(done);
  })

  .post("/:id/sync", zValidator("param", idParam), async (c) =>
    c.json(await syncElectionVoters(c.var, c.req.valid("param").id)),
  )

  // Avisos ao vivo para painel, cadastro e telão: etapas e cada voto ou indicação.
  .get("/:id/stream", zValidator("param", idParam), async (c) =>
    electionStream(c, await electionId(c.var.orgId, c.req.valid("param").id), ["stage", "progress"]),
  )

  .get("/:id/events", zValidator("param", idParam), async (c) =>
    c.json(await electionEvents(c.var.orgId, c.req.valid("param").id)),
  )

  // ---------- Eleitores ----------
  .get("/:id/voters", zValidator("param", idParam), async (c) =>
    c.json(await electionVoters(c.var.orgId, c.req.valid("param").id)),
  )

  .post(
    "/:id/voters",
    zValidator("param", idParam),
    zValidator("json", z.object({ personId: z.uuid() })),
    async (c) => {
      await addVoter(c.var, c.req.valid("param").id, c.req.valid("json").personId);
      return c.json(done, 201);
    },
  )

  .patch(
    "/:id/voters/:voterId",
    zValidator("param", voterParam),
    zValidator("json", electionVoterUpdateSchema),
    async (c) => {
      const { id, voterId } = c.req.valid("param");
      await updateVoter(c.var, id, voterId, c.req.valid("json"));
      return c.json(done);
    },
  )

  .delete("/:id/voters/:voterId", zValidator("param", voterParam), async (c) => {
    const { id, voterId } = c.req.valid("param");
    await removeVoter(c.var, id, voterId);
    return c.json(done);
  })

  // ---------- Cargos ----------
  .post("/:id/offices", zValidator("param", idParam), zValidator("json", electionOfficeSchema), async (c) => {
    await addOffice(c.var, c.req.valid("param").id, c.req.valid("json"));
    return c.json(done, 201);
  })

  .patch(
    "/:id/offices/:officeId",
    zValidator("param", officeParam),
    zValidator("json", electionOfficeSchema),
    async (c) => {
      const { id, officeId } = c.req.valid("param");
      await updateOffice(c.var, id, officeId, c.req.valid("json"));
      return c.json(done);
    },
  )

  .delete("/:id/offices/:officeId", zValidator("param", officeParam), async (c) => {
    const { id, officeId } = c.req.valid("param");
    await removeOffice(c.var, id, officeId);
    return c.json(done);
  })

  // ---------- Condução ----------
  .post("/:id/offices/:officeId/nominations/open", zValidator("param", officeParam), async (c) => {
    const { id, officeId } = c.req.valid("param");
    await openNominations(c.var, id, officeId);
    return c.json(done);
  })

  .post("/:id/offices/:officeId/nominations/close", zValidator("param", officeParam), async (c) => {
    const { id, officeId } = c.req.valid("param");
    await closeNominations(c.var, id, officeId);
    return c.json(done);
  })

  .post("/:id/offices/:officeId/rounds", zValidator("param", officeParam), async (c) => {
    const { id, officeId } = c.req.valid("param");
    await openRound(c.var, id, officeId);
    return c.json(done);
  })

  .post("/:id/rounds/:roundId/close", zValidator("param", roundParam), async (c) => {
    const { id, roundId } = c.req.valid("param");
    await closeRound(c.var, id, roundId);
    return c.json(done);
  })

  .post("/:id/offices/:officeId/acclaim", zValidator("param", officeParam), async (c) => {
    const { id, officeId } = c.req.valid("param");
    await acclaimOffice(c.var, id, officeId);
    return c.json(done);
  })

  .post("/:id/offices/:officeId/elect", zValidator("param", officeParam), zValidator("json", electBody), async (c) => {
    const { id, officeId } = c.req.valid("param");
    const { voterId, note } = c.req.valid("json");
    await elect(c.var, id, officeId, voterId, note);
    return c.json(done);
  })

  .put(
    "/:id/offices/:officeId/candidacies/:voterId",
    zValidator("param", officeParam.extend({ voterId: z.uuid() })),
    zValidator("json", z.object({ status: z.enum(["pending", "accepted", "declined"]) })),
    async (c) => {
      const { id, officeId, voterId } = c.req.valid("param");
      await setCandidacy(c.var, id, officeId, voterId, c.req.valid("json").status);
      return c.json(done);
    },
  )

  .post(
    "/:id/offices/:officeId/candidates",
    zValidator("param", officeParam),
    zValidator("json", voterBody),
    async (c) => {
      const { id, officeId } = c.req.valid("param");
      await includeCandidate(c.var, id, officeId, c.req.valid("json").voterId);
      return c.json(done);
    },
  )

  .post("/:id/offices/:officeId/reset", zValidator("param", officeParam), async (c) => {
    const { id, officeId } = c.req.valid("param");
    await resetOffice(c.var, id, officeId);
    return c.json(done);
  })

  // ---------- Lançar os eleitos na Diretoria ----------
  .get("/:id/board", zValidator("param", idParam), zValidator("query", yearQuery), async (c) =>
    c.json(await boardLaunchPreview(c.var.orgId, c.req.valid("param").id, c.req.valid("query").year)),
  )

  .post("/:id/board", zValidator("param", idParam), zValidator("json", yearQuery), async (c) =>
    c.json({ added: await launchToBoard(c.var, c.req.valid("param").id, c.req.valid("json").year) }),
  );
