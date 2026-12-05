import { schema } from "@sm/db";
import { and, eq, ne } from "drizzle-orm";
import { auth, setPassword } from "../platform/auth";
import { db } from "../platform/db";
import { passwordProblem } from "../platform/passwords";
import { refuse } from "../platform/refusal";

// A conta de quem entrou: em quais sociedades tem mandato e a própria senha.

// Depois de entrar pelo link no e-mail, há este tempo para criar a senha nova sem informar a anterior.
const linkResetMinutes = 30;
export type AppSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
const skipsCurrentPassword = (s: AppSession) =>
  s.user.mustChangePassword ||
  (s.session.signedInWithLink && Date.now() - new Date(s.session.createdAt).getTime() < linkResetMinutes * 60_000);

export const mandatesOf = (userId: string) =>
  db
    .select({
      organizationId: schema.organizations.id,
      organizationName: schema.organizations.name,
      role: schema.mandates.role,
      year: schema.mandates.year,
    })
    .from(schema.mandates)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.mandates.organizationId))
    .where(eq(schema.mandates.userId, userId));

async function credentialOf(userId: string) {
  const [credential] = await db
    .select({ password: schema.authAccounts.password })
    .from(schema.authAccounts)
    .where(and(eq(schema.authAccounts.userId, userId), eq(schema.authAccounts.providerId, "credential")));
  return credential;
}

/** Se a conta já tem senha: quem só entrou pelo link no e-mail cria a primeira sem informar a "senha atual". */
export async function passwordStatus(session: AppSession) {
  const credential = await credentialOf(session.user.id);
  return {
    hasPassword: !!credential?.password,
    needsCurrent: !!credential?.password && !skipsCurrentPassword(session),
  };
}

/** Criar a senha (primeiro acesso, sem pedir a provisória de novo) ou trocar (pede a senha atual). */
export async function changeOwnPassword(
  session: AppSession,
  { currentPassword, newPassword }: { currentPassword?: string; newPassword: string },
) {
  const problem = passwordProblem(newPassword);
  if (problem) throw refuse("weak_password", 400, { message: problem });

  const userId = session.user.id;
  const credential = await credentialOf(userId);
  const { password } = await auth.$context;
  // Sem senha ainda, ou acabou de entrar pelo link no e-mail (esqueci a senha): não há o que confirmar.
  if (credential?.password && !skipsCurrentPassword(session)) {
    if (!currentPassword || !(await password.verify({ hash: credential.password, password: currentPassword })))
      throw refuse("wrong_password", 400);
  }
  if (credential?.password && (await password.verify({ hash: credential.password, password: newPassword })))
    throw refuse("same_password", 400);
  await setPassword(db, userId, newPassword, null);
  // Outros aparelhos saem: quem soubesse a senha antiga não continua dentro.
  await db
    .delete(schema.authSessions)
    .where(and(eq(schema.authSessions.userId, userId), ne(schema.authSessions.id, session.session.id)));
}
