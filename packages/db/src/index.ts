import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * as schema from "./schema";

export function createDb(url = process.env.DATABASE_URL ?? "postgres://sm:sm@localhost:5432/society_manager") {
  return drizzle(postgres(url), { schema });
}

export type Db = ReturnType<typeof createDb>;
