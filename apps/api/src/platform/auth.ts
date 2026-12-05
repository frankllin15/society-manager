import { schema } from "@sm/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { username } from "better-auth/plugins/username";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { magicLinkMail, sendMail } from "./mailer";

export const auth = betterAuth({
  basePath: "/api/auth",
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.authUsers,
      session: schema.authSessions,
      account: schema.authAccounts,
      verification: schema.authVerifications,
    },
  }),
  // Também aceita o endereço que serviu a página (Host repassado pelo nginx): a URL do túnel rápido muda a cada
  // reinício e o acesso local (localhost:8080) segue valendo. Site de terceiros continua barrado: a origem dele não bate.
  trustedOrigins: (request) => {
    const host = request?.headers.get("host");
    return [process.env.WEB_URL ?? "http://localhost:5173", ...(host ? [`https://${host}`, `http://${host}`] : [])];
  },
  // Senha: só quem a diretoria deu acesso (ou quem criou a sociedade) tem conta; não existe cadastro aberto.
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128 },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    additionalFields: { signedInWithLink: { type: "boolean", defaultValue: false, input: false } },
  },
  user: {
    additionalFields: {
      mustChangePassword: { type: "boolean", defaultValue: false, input: false },
      tempPasswordExpiresAt: { type: "date", required: false, input: false },
    },
  },
  // Poucas tentativas por minuto: a senha provisória é legível e não pode ser adivinhada na força bruta.
  rateLimit: {
    enabled: process.env.NODE_ENV !== "test",
    customRules: { "/sign-in/username": { window: 60, max: 5 }, "/sign-in/email": { window: 60, max: 5 } },
  },
  databaseHooks: {
    session: {
      create: {
        // Senha provisória vencida não entra: a diretoria precisa gerar outra.
        before: async (session, ctx) => {
          // Entrou pelo link no e-mail: provou que o e-mail é seu e pode criar senha nova sem a anterior (esqueci a senha).
          if (ctx?.path === "/magic-link/verify") return { data: { ...session, signedInWithLink: true } };
          const [user] = await db
            .select({ must: schema.authUsers.mustChangePassword, expires: schema.authUsers.tempPasswordExpiresAt })
            .from(schema.authUsers)
            .where(eq(schema.authUsers.id, session.userId));
          if (user?.must && user.expires && user.expires < new Date()) return false;
        },
      },
    },
  },
  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: 30 }),
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        // Sem SMTP configurado o link aparece no console da API (desenvolvimento).
        if (!process.env.SMTP_HOST) console.log(`[magic-link] ${email}: ${url}`);
        else await sendMail(magicLinkMail(email, url));
      },
    }),
  ],
});

/** Grava a senha da conta (cria a credencial se ainda não existir). Usado pela diretoria e pela troca de senha. */
export async function setPassword(
  tx: Pick<typeof db, "select" | "insert" | "update">,
  userId: string,
  password: string,
  temporary: { expiresAt: Date } | null,
) {
  const hash = await (await auth.$context).password.hash(password);
  const [existing] = await tx
    .select({ id: schema.authAccounts.id })
    .from(schema.authAccounts)
    .where(and(eq(schema.authAccounts.userId, userId), eq(schema.authAccounts.providerId, "credential")));
  if (existing)
    await tx
      .update(schema.authAccounts)
      .set({ password: hash, updatedAt: new Date() })
      .where(eq(schema.authAccounts.id, existing.id));
  else
    await tx
      .insert(schema.authAccounts)
      .values({ id: crypto.randomUUID(), accountId: userId, providerId: "credential", userId, password: hash });
  await tx
    .update(schema.authUsers)
    .set({
      mustChangePassword: !!temporary,
      tempPasswordExpiresAt: temporary?.expiresAt ?? null,
      updatedAt: new Date(),
    })
    .where(eq(schema.authUsers.id, userId));
}
