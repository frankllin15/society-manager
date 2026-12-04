import { createDb } from "@sm/db";

export const db = createDb();

/** Transação aberta por db.transaction. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
