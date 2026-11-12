import { schema } from "@sm/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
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
  trustedOrigins: [process.env.WEB_URL ?? "http://localhost:5173"],
  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        // Sem SMTP configurado o link aparece no console da API (desenvolvimento).
        if (!process.env.SMTP_HOST) console.log(`[magic-link] ${email}: ${url}`);
        else await sendMail(magicLinkMail(email, url));
      },
    }),
  ],
});
