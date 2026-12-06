import { schema } from "@sm/db";
import { and, eq, sql } from "drizzle-orm";
import { linkMandates } from "../board/board";
import { setPassword } from "../platform/auth";
import { db, type Tx } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { isNoEmail, noEmailFor, readablePassword, usernameFromName } from "../platform/passwords";
import { refuse } from "../platform/refusal";

// Acesso de uma pessoa do cadastro ao sistema: o login dela e a senha provisória que a Diretoria gera.

/** Dias que a senha provisória vale; depois disso a diretoria gera outra. */
const tempPasswordDays = 7;

/** Login livre a partir do sugerido: ana.souza, ana.souza2, ana.souza3... */
async function freeUsername(tx: Tx, base: string) {
  const taken = new Set(
    (
      await tx
        .select({ username: schema.authUsers.username })
        .from(schema.authUsers)
        .where(sql`${schema.authUsers.username} like ${`${base}%`}`)
    ).map((u) => u.username),
  );
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

/** Situação do acesso da pessoa, sem nada da senha. */
export async function accessOf(userId: string | null) {
  if (!userId) return null;
  const [user] = await db
    .select({
      username: schema.authUsers.username,
      email: schema.authUsers.email,
      mustChangePassword: schema.authUsers.mustChangePassword,
      tempPasswordExpiresAt: schema.authUsers.tempPasswordExpiresAt,
    })
    .from(schema.authUsers)
    .where(eq(schema.authUsers.id, userId));
  if (!user) return null;
  return { ...user, email: isNoEmail(user.email) ? null : user.email };
}

/** Gerar acesso (primeira vez) ou redefinir a senha: devolve o login e uma senha provisória legível, mostrada uma vez só. */
export async function grantAccess(actor: Actor, personId: string) {
  const self = actor.mandate.userId;
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [person] = await tx
      .select()
      .from(schema.people)
      .where(and(eq(schema.people.organizationId, orgId), eq(schema.people.id, personId)));
    if (!person) throw refuse("not_found", 404);
    // A própria senha se troca em "Trocar minha senha", que pede a senha atual.
    if (person.userId === self) throw refuse("own_access", 409);

    let userId = person.userId;
    if (!userId) {
      // Quem já entrou pelo link no e-mail tem conta: reaproveita, em vez de criar outra.
      const [byEmail] = person.email
        ? await tx
            .select()
            .from(schema.authUsers)
            .where(sql`lower(${schema.authUsers.email}) = ${person.email.toLowerCase()}`)
        : [];
      if (byEmail) {
        // Cadastro com o e-mail de quem está pedindo: seria redefinir a própria senha por outro caminho.
        if (byEmail.id === self) throw refuse("own_access", 409);
        const [taken] = await tx
          .select({ id: schema.people.id })
          .from(schema.people)
          .where(and(eq(schema.people.organizationId, orgId), eq(schema.people.userId, byEmail.id)));
        if (taken) throw refuse("email_in_use", 409);
        userId = byEmail.id;
      } else {
        userId = crypto.randomUUID();
        const login = await freeUsername(tx, usernameFromName(person.fullName));
        // E-mail do cadastro feito pela diretoria: já vale como verificado. Sem isso, o primeiro login pelo link
        // no e-mail apagaria a senha que a pessoa criou (proteção do Better Auth contra conta de e-mail alheio).
        await tx.insert(schema.authUsers).values({
          id: userId,
          name: person.fullName,
          email: person.email?.toLowerCase() ?? noEmailFor(login),
          emailVerified: !!person.email,
          username: login,
          displayUsername: login,
        });
      }
      await tx.update(schema.people).set({ userId, updatedAt: new Date() }).where(eq(schema.people.id, person.id));
      await linkMandates(tx, orgId, person.id, userId);
    }

    const [user] = await tx.select().from(schema.authUsers).where(eq(schema.authUsers.id, userId));
    let login = user!.username;
    if (!login) {
      login = await freeUsername(tx, usernameFromName(person.fullName));
      await tx
        .update(schema.authUsers)
        .set({ username: login, displayUsername: login })
        .where(eq(schema.authUsers.id, userId));
    }
    const password = readablePassword();
    const expiresAt = new Date(Date.now() + tempPasswordDays * 24 * 60 * 60 * 1000);
    await setPassword(tx, userId, password, { expiresAt });
    // Redefinir derruba as sessões abertas: quem estava usando a senha antiga precisa entrar de novo.
    await tx.delete(schema.authSessions).where(eq(schema.authSessions.userId, userId));
    const reset = person.userId !== null;
    await audit({
      entity: "person_access",
      entityId: person.id,
      action: reset ? "update" : "create",
      after: { username: login, personId: person.id, temporaryUntil: expiresAt.toISOString() },
    });
    return { username: login, password, expiresAt: expiresAt.toISOString(), reset };
  });
}
