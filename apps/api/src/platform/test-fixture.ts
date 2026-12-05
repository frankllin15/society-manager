// Dados de teste isolados por execução; precisa do Postgres rodando.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { schema } from "@sm/db";
import { entryCategories, type MandateRole } from "@sm/shared";
import { getTableColumns, inArray } from "drizzle-orm";
import { getTableConfig, type PgColumn, PgTable } from "drizzle-orm/pg-core";
import { createApp } from "../app";
import { db } from "./db";
import { Refusal } from "./refusal";

export const currentYear = new Date().getFullYear();

const srcDir = join(import.meta.dir, "..");

/** Todo o código do API fora dos testes, com o caminho relativo a src ("cash/entries.ts"): o que os testes-guarda varrem. */
export function sourceFiles(): { path: string; text: string }[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
    );
  const files = walk(srcDir)
    .filter((p) => p.endsWith(".ts") && !p.endsWith(".test.ts"))
    .map((p) => ({ path: relative(srcDir, p).split(sep).join("/"), text: readFileSync(p, "utf8") }));
  // Varredura vazia ou na pasta errada deixaria os guardas passando sem conferir nada.
  if (!files.some((f) => f.path === "app.ts")) throw new Error(`sourceFiles não achou app.ts em ${srcDir}`);
  return files;
}

type OrgTable = PgTable & { organizationId: PgColumn };

/** Tabelas com organizationId, das que apontam para outras às apontadas: a ordem em que o cleanup apaga. */
export function cleanupOrder(): OrgTable[] {
  const tables = (Object.values(schema) as unknown[]).filter(
    (t): t is OrgTable => t instanceof PgTable && "organizationId" in getTableColumns(t),
  );
  const refs = new Map(
    tables.map((t) => [
      t,
      getTableConfig(t)
        .foreignKeys.map((fk) => fk.reference().foreignTable)
        .filter((r) => r !== t),
    ]),
  );
  const order: OrgTable[] = [];
  while (order.length < tables.length) {
    // Livre para apagar: nenhuma tabela ainda não apagada aponta para ela.
    const free = tables.filter(
      (t) => !order.includes(t) && !tables.some((o) => !order.includes(o) && refs.get(o)!.includes(t)),
    );
    if (free.length === 0) throw new Error("ciclo de chaves estrangeiras entre as tabelas da sociedade");
    order.push(...free);
  }
  return order;
}

type New<T extends PgTable> = Partial<T["$inferInsert"]>;

export function createFixture() {
  const app = createApp(async (req) => req.headers.get("x-test-user"));
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const defaultAccounts = new Map<string, string>();

  // Builders: gravam direto, sem passar pelas regras, para montar o estado que o teste precisa (inclusive o que as regras recusam).
  async function account(orgId: string, values: New<typeof schema.accounts> = {}) {
    const [row] = await db
      .insert(schema.accounts)
      .values({ name: "Banco", kind: "bank", ...values, organizationId: orgId })
      .returning();
    return row!;
  }
  /** Lançamentos, nesta ordem. Sem conta, usam uma conta padrão da sociedade; a direção vem da categoria. */
  async function entries(orgId: string, list: (New<typeof schema.entries> & { date: string })[]) {
    if (!list.some((e) => !e.accountId)) return insertEntries(orgId, list);
    if (!defaultAccounts.has(orgId)) defaultAccounts.set(orgId, (await account(orgId)).id);
    return insertEntries(orgId, list);
  }
  async function insertEntries(orgId: string, list: (New<typeof schema.entries> & { date: string })[]) {
    return db
      .insert(schema.entries)
      .values(
        list.map(({ category = "donation", ...e }) => ({
          accountId: defaultAccounts.get(orgId)!,
          direction: entryCategories[category].direction,
          amount: 1_000,
          description: category,
          category,
          ...e,
          organizationId: orgId,
        })),
      )
      .returning();
  }

  return {
    app,
    async org(name: string) {
      const [org] = await db.insert(schema.organizations).values({ name }).returning();
      orgIds.push(org!.id);
      return org!.id;
    },
    async user(orgId: string, role: MandateRole, year = currentYear) {
      const id = `test-${crypto.randomUUID()}`;
      await db.insert(schema.authUsers).values({ id, name: "Test", email: `${id}@test.local` });
      await db.insert(schema.mandates).values({ organizationId: orgId, userId: id, role, year });
      userIds.push(id);
      return id;
    },
    account,
    entries,
    async entry(orgId: string, values: New<typeof schema.entries> & { date: string }) {
      return (await entries(orgId, [values]))[0]!;
    },
    /** Pessoa do cadastro; com membership, já Sócio desde a data. */
    async person(
      orgId: string,
      fullName: string,
      {
        membership,
        ...values
      }: New<typeof schema.people> & {
        membership?: { type: "active" | "cooperating"; since: string; leftAt?: string };
      } = {},
    ) {
      const [person] = await db
        .insert(schema.people)
        .values({ ...values, fullName, organizationId: orgId })
        .returning();
      if (membership) {
        await db.insert(schema.memberships).values({
          organizationId: orgId,
          personId: person!.id,
          type: membership.type,
          enrolledAt: membership.since,
          leftAt: membership.leftAt,
        });
      }
      return person!;
    },
    /** Parâmetros do ano. */
    async yearParams(orgId: string, year: number, values: New<typeof schema.socialYears> = {}) {
      const [row] = await db
        .insert(schema.socialYears)
        .values({ monthlyFee: 1_000, minimumWage: 151_800, duesRateBps: 200, ...values, organizationId: orgId, year })
        .returning();
      return row!;
    },
    request(
      path: string,
      user?: string,
      init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
    ) {
      const headers: Record<string, string> = { ...init.headers, ...(user ? { "x-test-user": user } : {}) };
      if (init.body !== undefined) headers["content-type"] = "application/json";
      return app.request(path, {
        method: init.method ?? "GET",
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
    },
    /** Para os testes que criam sociedades ou contas pela própria API (criar sociedade, gerar acesso). */
    track(ids: { orgId?: string; userId?: string }) {
      if (ids.orgId) orgIds.push(ids.orgId);
      if (ids.userId) userIds.push(ids.userId);
    },
    async cleanup() {
      if (orgIds.length) {
        // Contas criadas por "Gerar acesso" ficam ligadas às pessoas das sociedades de teste.
        const linked = await db
          .select({ userId: schema.people.userId })
          .from(schema.people)
          .where(inArray(schema.people.organizationId, orgIds));
        for (const { userId } of linked) if (userId) userIds.push(userId);
        // Tabelas sem organizationId (votos, indicações) saem em cascata com a eleição.
        for (const t of cleanupOrder()) await db.delete(t).where(inArray(t.organizationId, orgIds));
        await db.delete(schema.organizations).where(inArray(schema.organizations.id, orgIds));
      }
      if (userIds.length) await db.delete(schema.authUsers).where(inArray(schema.authUsers.id, userIds));
    },
  };
}

/** O code da recusa de uma promessa: null se deu certo; outro erro passa adiante. */
export const refusalOf = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => {
      if (e instanceof Refusal) return e.code;
      throw e;
    },
  );
