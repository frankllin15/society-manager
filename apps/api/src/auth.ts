import { schema } from "@sm/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { db } from "./db";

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
  trustedOrigins: [process.env.WEB_URL ?? "http://localhost:5173"],
  plugins: [
    magicLink({
      // shortcut: só escreve o link no console; trocar por envio de e-mail antes de ir para produção.
      sendMagicLink: async ({ email, url }) => {
        console.log(`[magic-link] ${email}: ${url}`);
      },
    }),
  ],
});
