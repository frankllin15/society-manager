import { schema } from "@sm/db";
import { membershipRoll } from "@sm/shared";
import { eq } from "drizzle-orm";
import { db } from "../platform/db";
import type { Tx } from "../platform/db";

// Rol de sócios da Sociedade: carrega os Vínculos uma vez e responde quem é Sócio, e de que tipo, em cada data.
export async function roll(orgId: string, q: Tx | typeof db = db) {
  return membershipRoll(await q.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId)));
}
