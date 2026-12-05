// Uso: bun run load-test   (precisa da instância local no ar: bun run instance, e do k6 instalado)
// Cria sociedades de teste com dados realistas, entra com contas reais, roda o k6 contra http://localhost:8080
// e mostra o que mudou nas estatísticas do Postgres. No fim apaga tudo que criou.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auth, setPassword } from "../../apps/api/src/platform/auth";
import { db } from "../../apps/api/src/platform/db";
import { createFixture, currentYear } from "../../apps/api/src/platform/test-fixture";
import { schema } from "../../packages/db/src/index";

const BASE_URL = process.env.LOAD_BASE_URL ?? "http://localhost:8080";
const ORGS = 5; // 5 sociedades x 20 contas = 100 usuários simultâneos
const USERS_PER_ORG = 20;
const PEOPLE_PER_ORG = 150;
const TRANSACTIONS_PER_ORG = 800;
const ACTIVITIES_PER_ORG = 20;
const roles = ["president", "vice_president", "first_secretary", "second_secretary", "treasurer"] as const;
const categories = ["monthly_fee", "donation", "sale", "event_expense", "purchase"] as const;
const outCategories = new Set(["event_expense", "purchase"]);

const fixture = createFixture();
const pg = db.$client; // SQL cru via postgres.js: drizzle-orm não resolve fora dos workspaces
const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;
const day = (i: number) => {
  const d = new Date(currentYear, 0, 1 + (i % 320));
  return d.toISOString().slice(0, 10);
};

async function seed() {
  const users: { cookie: string; orgId: string }[] = [];
  const run = crypto.randomUUID().slice(0, 6);
  for (let o = 0; o < ORGS; o++) {
    const orgId = await fixture.org(`Teste Carga ${run} #${o + 1}`);
    await db
      .insert(schema.socialYears)
      .values({ organizationId: orgId, year: currentYear, monthlyFee: 1000, minimumWage: 151800, duesRateBps: 100 });
    const accounts = await db
      .insert(schema.accounts)
      .values([
        { organizationId: orgId, name: "Banco", kind: "bank" },
        { organizationId: orgId, name: "Caixa", kind: "cash" },
      ])
      .returning();
    const people = await db
      .insert(schema.people)
      .values(
        Array.from({ length: PEOPLE_PER_ORG }, (_, i) => ({
          organizationId: orgId,
          fullName: `Pessoa Carga ${i + 1}`,
          phone: "(11) 90000-0000",
        })),
      )
      .returning({ id: schema.people.id });
    await db.insert(schema.memberships).values(
      people.map((p, i) => ({
        organizationId: orgId,
        personId: p.id,
        type: i % 4 ? ("active" as const) : ("cooperating" as const),
        enrolledAt: `${currentYear - 2}-03-01`,
      })),
    );
    await db.insert(schema.activities).values(
      Array.from({ length: ACTIVITIES_PER_ORG }, (_, i) => ({
        organizationId: orgId,
        title: `Atividade ${i + 1}`,
        startDate: day(i * 15),
      })),
    );
    await db.insert(schema.entries).values(
      Array.from({ length: TRANSACTIONS_PER_ORG }, (_, i) => {
        const category = pick(categories);
        return {
          organizationId: orgId,
          accountId: pick(accounts).id,
          date: day(i),
          category,
          direction: outCategories.has(category) ? ("out" as const) : ("in" as const),
          amount: 500 + Math.floor(Math.random() * 20000),
          description: `Lançamento ${i + 1}`,
          personId: category === "monthly_fee" ? pick(people).id : null,
        };
      }),
    );

    for (let u = 0; u < USERS_PER_ORG; u++) {
      const userId = await fixture.user(orgId, roles[u % roles.length]!);
      const username = `carga_${run}_${o}_${u}`;
      const password = crypto.randomUUID();
      await pg`update auth_users set username = ${username} where id = ${userId}`;
      await setPassword(db, userId, password, null);
      // Login dentro do processo: pela HTTP o limite de 5 tentativas/min por IP barraria 100 logins.
      const res = await auth.api.signInUsername({ body: { username, password }, asResponse: true });
      const token = res.headers
        .getSetCookie()
        .map((c) => c.split(";")[0]!)
        .find((c) => c.includes("session_token="))
        ?.split("=")
        .slice(1)
        .join("=");
      if (!token) throw new Error(`login falhou para ${username}: ${res.status}`);
      // A instância usa o nome __Secure- quando PUBLIC_URL é https; manda os dois e ela lê o que espera.
      users.push({ orgId, cookie: `better-auth.session_token=${token}; __Secure-better-auth.session_token=${token}` });
    }
  }
  return users;
}

const rows = async (q: PromiseLike<readonly unknown[]>) => [...(await q)] as Record<string, unknown>[];

async function snapshot() {
  return {
    db: (
      await rows(pg`
      select xact_commit, xact_rollback, blks_read, blks_hit, tup_fetched, tup_inserted, tup_updated, deadlocks, temp_files, temp_bytes
      from pg_stat_database where datname = current_database()`)
    )[0]!,
    tables: await rows(
      pg`select relname, seq_scan, seq_tup_read, coalesce(idx_scan, 0) as idx_scan from pg_stat_user_tables`,
    ),
  };
}

// Durante o teste: pico de conexões e de consultas esperando lock.
function sampleActivity() {
  const peak = { connections: 0, active: 0, waitingLock: 0 };
  const timer = setInterval(async () => {
    const [r] = await rows(pg`
      select count(*)::int as connections,
             count(*) filter (where state = 'active')::int as active,
             count(*) filter (where wait_event_type = 'Lock')::int as waiting_lock
      from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`);
    peak.connections = Math.max(peak.connections, Number(r!.connections));
    peak.active = Math.max(peak.active, Number(r!.active));
    peak.waitingLock = Math.max(peak.waitingLock, Number(r!.waiting_lock));
  }, 1000);
  return { peak, stop: () => clearInterval(timer) };
}

function report(
  before: Awaited<ReturnType<typeof snapshot>>,
  after: Awaited<ReturnType<typeof snapshot>>,
  peak: ReturnType<typeof sampleActivity>["peak"],
) {
  const d = (k: string) => Number(after.db[k]) - Number(before.db[k]);
  const reads = d("blks_read"),
    hits = d("blks_hit");
  console.log("\n=== Postgres durante o teste ===");
  console.table({
    "transações (commit)": d("xact_commit"),
    rollbacks: d("xact_rollback"),
    "cache hit %": hits + reads ? Number(((hits / (hits + reads)) * 100).toFixed(2)) : 100,
    "linhas lidas": d("tup_fetched"),
    "linhas inseridas": d("tup_inserted"),
    "linhas alteradas": d("tup_updated"),
    deadlocks: d("deadlocks"),
    "arquivos temporários": d("temp_files"),
    "pico de conexões": peak.connections,
    "pico de consultas ativas": peak.active,
    "pico esperando lock": peak.waitingLock,
  });
  const prev = new Map(before.tables.map((t) => [t.relname, t]));
  const scans = after.tables
    .map((t) => {
      const p = prev.get(t.relname);
      return {
        tabela: t.relname,
        seq_scan: Number(t.seq_scan) - Number(p?.seq_scan ?? 0),
        linhas_varridas: Number(t.seq_tup_read) - Number(p?.seq_tup_read ?? 0),
        idx_scan: Number(t.idx_scan) - Number(p?.idx_scan ?? 0),
      };
    })
    .filter((t) => t.linhas_varridas > 0)
    .sort((a, b) => b.linhas_varridas - a.linhas_varridas)
    .slice(0, 10);
  console.log("Tabelas com mais varredura sequencial (candidatas a índice):");
  console.table(scans);
}

let exitCode = 0;
try {
  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null);
  if (!health?.ok) throw new Error(`instância fora do ar em ${BASE_URL} (rode bun run instance)`);

  console.log(`Criando ${ORGS} sociedades com ${USERS_PER_ORG} contas cada...`);
  const users = await seed();
  const probe = await fetch(`${BASE_URL}/api/me/mandates`, { headers: { cookie: users[0]!.cookie } });
  if (probe.status !== 200)
    throw new Error(
      `a instância recusou a sessão (${probe.status}): o BETTER_AUTH_SECRET do .env é o mesmo do container?`,
    );

  const usersFile = join(tmpdir(), `sm-load-users-${process.pid}.json`);
  await Bun.write(usersFile, JSON.stringify({ year: currentYear, users }));

  const before = await snapshot();
  const sampler = sampleActivity();
  const k6 = Bun.spawn(["k6", "run", ...process.argv.slice(2), join(import.meta.dir, "scenario.js")], {
    env: { ...process.env, BASE_URL, USERS_FILE: usersFile },
    stdio: ["inherit", "inherit", "inherit"],
  });
  exitCode = await k6.exited; // 99 = algum limite (threshold) do k6 estourou
  sampler.stop();
  report(before, await snapshot(), sampler.peak);
  await Bun.file(usersFile).delete();
} catch (err) {
  console.error(`Teste de carga falhou: ${(err as Error).message}`);
  exitCode = 1;
} finally {
  console.log("Apagando os dados de teste...");
  await fixture.cleanup();
}
process.exit(exitCode);
