// Aplica as migrations pendentes sem drizzle-kit, para rodar dentro do container da API.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://sm:sm@localhost:5432/society_manager";
const migrationsFolder = process.env.MIGRATIONS_DIR ?? `${import.meta.dir}/../../migrations`;

// onnotice: o Postgres avisa "já existe, ignorando" a cada execução; não é erro.
const client = postgres(url, { max: 1, onnotice: () => {} });
await migrate(drizzle(client), { migrationsFolder });
await client.end();
console.log("Migrations aplicadas.");
