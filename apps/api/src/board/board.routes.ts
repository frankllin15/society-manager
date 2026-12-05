import { zValidator } from "@hono/zod-validator";
import { boardMemberSchema, mandateRoles, roleLabels } from "@sm/shared";
import { Hono } from "hono";
import { z } from "zod";
import { boardInviteMail, sendMail } from "../platform/mailer";
import type { TenantEnv } from "../platform/tenancy";
import { addToBoard, boardOfYear, changeRole, removeFromBoard } from "./board";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const idParam = z.object({ id: z.uuid() });

export const boardRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) =>
    c.json(await boardOfYear(c.var.orgId, c.req.valid("query").year)),
  )

  .post("/", zValidator("json", boardMemberSchema), async (c) => {
    const input = c.req.valid("json");
    const { mandate, orgName } = await addToBoard(c.var, input);
    // Pela pessoa do cadastro, ela já tem login e senha: não há convite por e-mail.
    if (!input.email) return c.json({ ...mandate, invite: "none" as const }, 201);

    // Falha no e-mail não desfaz a inclusão: a pessoa ainda consegue entrar pelo /entrar.
    const invite = await sendMail(boardInviteMail(input.email, orgName, roleLabels[input.role], input.year)).catch(
      (err) => {
        console.error("[mail] convite não enviado:", err);
        return "failed" as const;
      },
    );
    return c.json({ ...mandate, invite }, 201);
  })

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await removeFromBoard(c.var, c.req.valid("param").id);
    return c.json({ ok: true });
  })

  .patch(
    "/:id",
    zValidator("param", idParam),
    zValidator("json", z.object({ role: z.enum(mandateRoles) })),
    async (c) => c.json(await changeRole(c.var, c.req.valid("param").id, c.req.valid("json").role)),
  );
