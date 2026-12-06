import { schema } from "@sm/db";
import type { OrgSetupInput } from "@sm/shared";
import { eq, sql } from "drizzle-orm";
import { setPassword } from "../platform/auth";
import { db } from "../platform/db";
import { scoped } from "../platform/org-write";
import { noEmailFor, passwordProblem } from "../platform/passwords";
import { refuse } from "../platform/refusal";

// Criação de sociedade aberta, sem login: qualquer pessoa cria a sua e entra como presidente.

/** Cria a sociedade, a conta de quem a abriu (já com a senha escolhida) e o mandato de presidente do ano. */
export async function createOrganization(input: OrgSetupInput) {
  const problem = passwordProblem(input.password);
  if (problem) throw refuse("weak_password", 400, { message: problem });

  // Não passa por orgWrite: a Sociedade ainda não existe; ela nasce nesta transação.
  return db.transaction(async (tx) => {
    // Um cadastro por vez: sem isto, dois envios simultâneos passam juntos pela checagem de login e e-mail.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('org-setup'))`);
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
    // A Sociedade nasce nesta transação: o Histórico começa nela, em nome de quem a abriu.
    const { audit } = scoped(tx, { orgId: org!.id, userId });
    await audit({ entity: "person", entityId: person!.id, action: "create", after: person });
    await audit({ entity: "mandate", entityId: mandate!.id, action: "create", after: mandate });
    return { organizationId: org!.id, username: input.username };
  });
}
