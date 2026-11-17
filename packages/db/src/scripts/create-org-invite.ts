// Gera um link de uso único para criar uma sociedade nova (administrador da plataforma).
// Uso: bun run create-org-invite [dias de validade, padrão 14] [endereço do site, padrão WEB_URL ou http://localhost:5173]
import { randomBytes } from "node:crypto";
import { createDb, schema } from "../index";

const days = Number(process.argv[2] ?? 14);
const site = (process.argv[3] ?? process.env.WEB_URL ?? "http://localhost:5173").replace(/\/$/, "");
if (!Number.isInteger(days) || days < 1 || days > 90) {
  console.error("Uso: create-org-invite [dias de validade, 1 a 90] [endereço do site]");
  process.exit(1);
}

const db = createDb();
const token = randomBytes(24).toString("base64url");
const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
await db.insert(schema.orgSetupInvites).values({ token, expiresAt });

console.log(`Link para criar a sociedade (vale até ${expiresAt.toLocaleDateString("pt-BR")}, uma vez só):`);
console.log(`${site}/criar-sociedade/${token}`);
process.exit(0);
