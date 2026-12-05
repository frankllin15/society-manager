// Concede um mandato da diretoria a um usuário que já entrou ao menos uma vez pelo link de acesso.
// Uso: bun run grant-mandate <email> <cargo> <ano> "<nome da sociedade>"
import { and, eq } from "drizzle-orm";
import { createDb, schema } from "../index";

const [email, role, yearArg, orgName] = process.argv.slice(2);
const roles = schema.mandateRole.enumValues;
const year = Number(yearArg);

if (!email || !orgName || !Number.isInteger(year) || !roles.includes(role as (typeof roles)[number])) {
  console.error(`Uso: grant-mandate <email> <${roles.join("|")}> <ano> "<nome da sociedade>"`);
  process.exit(1);
}

const db = createDb();
const [user] = await db.select().from(schema.authUsers).where(eq(schema.authUsers.email, email));
if (!user) {
  console.error(`Usuário ${email} não encontrado. Peça para ele entrar uma vez pelo link de acesso.`);
  process.exit(1);
}

let [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.name, orgName));
org ??= (await db.insert(schema.organizations).values({ name: orgName }).returning())[0]!;

const existing = await db
  .select()
  .from(schema.mandates)
  .where(
    and(
      eq(schema.mandates.organizationId, org.id),
      eq(schema.mandates.userId, user.id),
      eq(schema.mandates.year, year),
    ),
  );
if (existing.length === 0) {
  await db.insert(schema.mandates).values({
    organizationId: org.id,
    userId: user.id,
    role: role as (typeof roles)[number],
    year,
  });
}

console.log(`${email} é ${role} de "${org.name}" (${org.id}) em ${year}.`);
process.exit(0);
