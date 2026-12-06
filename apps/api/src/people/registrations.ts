import { schema } from "@sm/db";
import { nameKey, personSchema } from "@sm/shared";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// Fichas recebidas pelo link público (public-form.ts): a Diretoria aprova, criando ou atualizando a pessoa, ou recusa.

const newToken = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");

/** O link do formulário e as fichas, cada uma com a pessoa já cadastrada de mesmo nome ou e-mail, para atualizar em vez de duplicar. */
export async function registrationsOf(orgId: string) {
  const [[org], requests, people] = await Promise.all([
    db
      .select({ token: schema.organizations.registrationToken })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, orgId)),
    db
      .select()
      .from(schema.registrationRequests)
      .where(eq(schema.registrationRequests.organizationId, orgId))
      .orderBy(desc(schema.registrationRequests.createdAt))
      .limit(200),
    db.select().from(schema.people).where(eq(schema.people.organizationId, orgId)),
  ]);
  const byName = new Map(people.map((p) => [nameKey(p.fullName), p]));
  const byEmail = new Map(people.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p]));
  return {
    token: org?.token ?? null,
    requests: requests.map((r) => {
      const payload = r.payload as { fullName: string; email?: string | null };
      const match =
        byName.get(nameKey(payload.fullName)) ?? (payload.email ? byEmail.get(payload.email.toLowerCase()) : undefined);
      return {
        ...r,
        payload: r.payload as Record<string, unknown>,
        // O cadastro atual vai junto para a diretoria ver só o que a ficha muda.
        suggestedPerson: match ? { id: match.id, fullName: match.fullName, current: personFields(match) } : null,
      };
    }),
  };
}

/** Gera um link novo (o antigo deixa de valer) ou desativa o formulário (token null). */
export async function setFormLink(actor: Actor, enabled: boolean) {
  const token = enabled ? newToken() : null;
  await orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [before] = await tx.select().from(schema.organizations).where(eq(schema.organizations.id, orgId));
    await tx
      .update(schema.organizations)
      .set({ registrationToken: token, updatedAt: new Date() })
      .where(eq(schema.organizations.id, orgId));
    // O segredo não vai para o histórico: só se o link foi trocado ou desativado.
    await audit({
      entity: "registration_link",
      entityId: orgId,
      action: "update",
      before: { enabled: before?.registrationToken != null },
      after: { enabled: token !== null, regenerated: token !== null },
    });
  });
  return token;
}

/** Aprovar cria a pessoa ou, com personId, atualiza a já cadastrada. */
export async function approveRegistration(actor: Actor, id: string, personId?: string) {
  return orgWrite(actor, async ({ tx, orgId, userId, audit }) => {
    const [request] = await tx
      .select()
      .from(schema.registrationRequests)
      .where(
        and(
          eq(schema.registrationRequests.organizationId, orgId),
          eq(schema.registrationRequests.id, id),
          eq(schema.registrationRequests.status, "pending"),
        ),
      );
    if (!request) throw refuse("not_found", 404);
    const data = personSchema.parse(request.payload);

    let person: typeof schema.people.$inferSelect;
    if (personId) {
      const where = and(eq(schema.people.organizationId, orgId), eq(schema.people.id, personId));
      const [before] = await tx.select().from(schema.people).where(where);
      if (!before) throw refuse("not_found", 404);
      // A ficha só preenche ou corrige o que veio preenchido; campo em branco não apaga o cadastro.
      const changes = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined));
      [person] = (await tx
        .update(schema.people)
        .set({ ...changes, updatedAt: new Date() })
        .where(where)
        .returning()) as [typeof person];
      await audit({
        entity: "person",
        entityId: person.id,
        action: "update",
        before,
        after: { ...person, source: "registration" },
      });
    } else {
      [person] = (await tx
        .insert(schema.people)
        .values({ ...data, organizationId: orgId })
        .returning()) as [typeof person];
      await audit({
        entity: "person",
        entityId: person.id,
        action: "create",
        after: { ...person, source: "registration" },
      });
    }
    await tx
      .update(schema.registrationRequests)
      .set({ status: "approved", personId: person.id, reviewedBy: userId, reviewedAt: new Date() })
      .where(eq(schema.registrationRequests.id, id));
    return person;
  });
}

/** Recusar uma ficha ainda não aprovada. */
export async function rejectRegistration(actor: Actor, id: string) {
  const [row] = await db
    .update(schema.registrationRequests)
    .set({ status: "rejected", reviewedBy: actor.mandate.userId, reviewedAt: new Date() })
    .where(
      and(
        eq(schema.registrationRequests.organizationId, actor.orgId),
        eq(schema.registrationRequests.id, id),
        ne(schema.registrationRequests.status, "approved"),
      ),
    )
    .returning();
  if (!row) throw refuse("not_found", 404);
}

const personFields = ({
  id: _id,
  organizationId: _o,
  userId: _u,
  createdAt: _c,
  updatedAt: _up,
  ...fields
}: typeof schema.people.$inferSelect): Record<string, unknown> => fields;
