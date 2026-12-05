import { schema } from "@sm/db";
import type { OrgSetupInput } from "@sm/shared";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { setPassword } from "../platform/auth";
import { db } from "../platform/db";
import { scoped } from "../platform/org-write";
import { noEmailFor, passwordProblem } from "../platform/passwords";
import { refuse } from "../platform/refusal";

// Criação de sociedade sem login, pelo segredo do link de convite.

// Convite de criação de sociedade: válido se ainda não foi usado e não venceu.
const openInvite = (token: string) =>
  and(
    eq(schema.orgSetupInvites.token, token),
    isNull(schema.orgSetupInvites.usedAt),
    gt(schema.orgSetupInvites.expiresAt, new Date()),
  );

export async function assertInviteOpen(token: string) {
  const [invite] = await db
    .select({ id: schema.orgSetupInvites.id })
    .from(schema.orgSetupInvites)
    .where(openInvite(token));
  if (!invite) throw refuse("invite_invalid", 404);
}

/** Cria a sociedade, a conta de quem abriu o link (já com a senha escolhida) e o mandato de presidente do ano. */
export async function createOrganization(token: string, input: OrgSetupInput) {
  const problem = passwordProblem(input.password);
  if (problem) throw refuse("weak_password", 400, { message: problem });

  // Não passa por orgWrite: a Sociedade ainda não existe; ela nasce nesta transação.
  return db.transaction(async (tx) => {
    const [takenLogin] = await tx
      .select({ id: schema.authUsers.id })
      .from(schema.authUsers)
      .where(eq(schema.authUsers.username, input.username));
    if (takenLogin) throw refuse("username_taken", 409);
    const email = input.email?.toLowerCase() ?? null;
    if (email) {
      const [takenEmail] = await tx
        .select({ id: schema.authUsers.id })
        .from(schema.authUsers)
        .where(sql`lower(${schema.authUsers.email}) = ${email}`);
      if (takenEmail) throw refuse("email_taken", 409);
    }
    // Marca o convite como usado antes de criar: dois envios ao mesmo tempo não criam duas sociedades.
    const [invite] = await tx
      .update(schema.orgSetupInvites)
      .set({ usedAt: new Date() })
      .where(openInvite(token))
      .returning();
    if (!invite) throw refuse("invite_invalid", 404);

    const [org] = await tx.insert(schema.organizations).values({ name: input.organizationName }).returning();
    const userId = crypto.randomUUID();
    await tx.insert(schema.authUsers).values({
      id: userId,
      name: input.fullName,
      email: email ?? noEmailFor(input.username),
      username: input.username,
      displayUsername: input.username,
    });
    await setPassword(tx, userId, input.password, null);
    const [person] = await tx
      .insert(schema.people)
      .values({ organizationId: org!.id, fullName: input.fullName, email, userId })
      .returning();
    const [mandate] = await tx
      .insert(schema.mandates)
      .values({ organizationId: org!.id, userId, role: "president", year: new Date().getFullYear() })
      .returning();
    await tx
      .update(schema.orgSetupInvites)
      .set({ organizationId: org!.id })
      .where(eq(schema.orgSetupInvites.id, invite.id));
    // A Sociedade nasce nesta transação: o Histórico começa nela, em nome de quem a abriu.
    const { audit } = scoped(tx, { orgId: org!.id, userId });
    await audit({ entity: "person", entityId: person!.id, action: "create", after: person });
    await audit({ entity: "mandate", entityId: mandate!.id, action: "create", after: mandate });
    return { organizationId: org!.id, username: input.username };
  });
}
