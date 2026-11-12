import { createDb } from "@sm/db";
import { sql } from "drizzle-orm";
import { Hono } from "hono";

const db = createDb();

export const app = new Hono()
  .basePath("/api")
  .get("/health", async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ status: "ok" as const, database: "up" as const });
    } catch {
      return c.json({ status: "degraded" as const, database: "down" as const }, 503);
    }
  });

// Tipo exportado para o cliente tipado (hc) do front.
export type AppType = typeof app;
