import { inferAdditionalFields, magicLinkClient, usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  baseURL: window.location.origin,
  plugins: [
    magicLinkClient(),
    usernameClient(),
    // Campos que a API acrescenta ao usuário (ver apps/api/src/platform/auth.ts).
    inferAdditionalFields({
      user: { mustChangePassword: { type: "boolean" }, tempPasswordExpiresAt: { type: "date", required: false } },
    }),
  ],
});

/** Nome a mostrar no topo: o login, ou o e-mail de quem ainda entra só pelo link. */
export const shownLogin = (user: { email: string; username?: string | null }) =>
  user.username ?? (user.email.endsWith("@sem-email.invalid") ? "" : user.email);
