import { schema } from "@sm/db";
import type { RegistrationInput } from "@sm/shared";
import { and, count, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { refuse } from "../platform/refusal";

// Ficha cadastral sem login, pelo segredo do link da sociedade. A Diretoria aprova cada ficha em registrations.ts.

const maxPending = 200;

/** A Sociedade do link; link desativado ou trocado fecha o formulário. */
export async function formOrganization(token: string) {
  const [org] = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.registrationToken, token));
  if (!org) throw refuse("form_closed", 404);
  return org;
}

export async function submitForm(
  token: string,
  { consent: _consent, website: _website, ...payload }: RegistrationInput,
) {
  const org = await formOrganization(token);
  const [{ pending } = { pending: 0 }] = await db
    .select({ pending: count() })
    .from(schema.registrationRequests)
    .where(
      and(eq(schema.registrationRequests.organizationId, org.id), eq(schema.registrationRequests.status, "pending")),
    );
  if (pending >= maxPending) throw refuse("too_many_requests", 429);
  await db.insert(schema.registrationRequests).values({ organizationId: org.id, payload });
}
