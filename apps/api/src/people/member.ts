import { schema } from "@sm/db";
import { type RegistrationInput, today } from "@sm/shared";
import { and, asc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { feeOverview } from "../fees/fees";
import { db } from "../platform/db";
import { isNoEmail } from "../platform/passwords";
import { refuse } from "../platform/refusal";
import { roll } from "./roll";

// Portal do sócio: o que a própria pessoa vê das sociedades em que tem cadastro.

export type MemberUser = { id: string; email: string };

/** A conta de quem entrou; sem ela, a sessão não vale mais. */
export async function memberUser(userId: string): Promise<MemberUser> {
  const [user] = await db
    .select({ id: schema.authUsers.id, email: schema.authUsers.email })
    .from(schema.authUsers)
    .where(eq(schema.authUsers.id, userId));
  if (!user) throw refuse("unauthenticated", 401);
  return user;
}

// O sócio é reconhecido pela conta ligada ao cadastro ("Gerar acesso" na ficha). Sem ligação, vale o e-mail do cadastro:
// quem entrou pelo link no e-mail já provou que o e-mail é dele.
async function peopleOf(user: MemberUser, orgId?: string) {
  const byEmail = isNoEmail(user.email)
    ? undefined
    : and(isNull(schema.people.userId), sql`lower(${schema.people.email}) = ${user.email.toLowerCase()}`);
  return db
    .select()
    .from(schema.people)
    .where(
      and(or(eq(schema.people.userId, user.id), byEmail), orgId ? eq(schema.people.organizationId, orgId) : undefined),
    );
}

export async function memberOrganizations(user: MemberUser) {
  const people = await peopleOf(user);
  if (people.length === 0) return [];
  const orgs = await db
    .select()
    .from(schema.organizations)
    .where(inArray(schema.organizations.id, [...new Set(people.map((p) => p.organizationId))]));
  const rolls = new Map(await Promise.all(orgs.map(async (o) => [o.id, await roll(o.id)] as const)));
  return orgs.map((o) => ({
    organizationId: o.id,
    organizationName: o.name,
    people: people
      .filter((p) => p.organizationId === o.id)
      .map((p) => ({ personId: p.id, fullName: p.fullName, membershipType: rolls.get(o.id)!.typeOn(p.id, today()) })),
  }));
}

export async function memberPortal(user: MemberUser, orgId: string) {
  const people = await peopleOf(user, orgId);
  if (people.length === 0) throw refuse("forbidden", 403);
  const year = new Date().getFullYear();
  const now = today();
  const ids = new Set(people.map((p) => p.id));
  const [[org], fees, activities] = await Promise.all([
    db.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, orgId)),
    feeOverview(orgId, year),
    db
      .select({
        id: schema.activities.id,
        title: schema.activities.title,
        startDate: schema.activities.startDate,
        endDate: schema.activities.endDate,
        location: schema.activities.location,
      })
      .from(schema.activities)
      .where(
        and(
          eq(schema.activities.organizationId, orgId),
          or(gte(schema.activities.startDate, now), gte(schema.activities.endDate, now)),
        ),
      )
      .orderBy(asc(schema.activities.startDate))
      .limit(30),
  ]);
  // Só a própria linha da grade: o sócio não vê a situação dos outros.
  const ownFees = fees.rows
    .filter((r) => ids.has(r.personId))
    .map(({ personId, fullName, periods, due, paidDue }) => ({
      personId,
      fullName,
      periods: periods.map(({ period, state }) => ({ period, state })),
      due,
      paidDue,
    }));
  return {
    organizationName: org?.name ?? "",
    year,
    feeModel: fees.feeModel,
    fee: fees.fee,
    fees: ownFees,
    activities,
    profiles: people.map(({ organizationId: _o, createdAt: _c, updatedAt: _u, ...p }) => p),
  };
}

/** Atualização do próprio cadastro: vira uma ficha que a diretoria aprova em "Fichas". */
export async function requestProfileUpdate(
  user: MemberUser,
  orgId: string,
  { consent: _consent, website: _website, ...payload }: RegistrationInput,
) {
  const [person] = await peopleOf(user, orgId);
  if (!person) throw refuse("forbidden", 403);
  // O e-mail do cadastro não muda por aqui: sem conta ligada, é ele que identifica o sócio.
  await db
    .insert(schema.registrationRequests)
    .values({ organizationId: orgId, payload: { ...payload, email: person.email } });
}
