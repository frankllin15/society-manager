// Uso único: converte um banco do esquema antigo (tabela transactions, migrações 0000–0022) para o esquema atual
// (tabela entries com origin, migração única 0000_init), sem perder dados. Faça `bun run backup` antes.
//   bun scripts/migrate-entries.ts [DATABASE_URL]
// Tudo roda numa transação: se algo falhar, o banco fica como estava.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createDb } from "../packages/db/src/index";

const url = process.argv[2] ?? process.env.DATABASE_URL ?? "postgres://sm:sm@localhost:5432/society_manager";
const migrations = join(import.meta.dir, "..", "packages", "db", "migrations");
const journal = JSON.parse(readFileSync(join(migrations, "meta", "_journal.json"), "utf8")) as {
  entries: { tag: string; when: number }[];
};
if (journal.entries.length !== 1) throw new Error("Este script espera só a migração 0000_init.");
const init = journal.entries[0]!;
const hash = createHash("sha256")
  .update(readFileSync(join(migrations, `${init.tag}.sql`), "utf8"))
  .digest("hex");

// fee_coverages_transaction_id_transactions_id_fk → fee_coverages_entry_id_entries_id_fk
const renamed = (name: string) => name.replaceAll("transactions", "entries").replaceAll("transaction", "entry");

const sql = createDb(url).$client;
try {
  const [state] = await sql`select to_regclass('public.transactions') as old, to_regclass('public.entries') as new`;
  if (state!.new && !state!.old) {
    console.log("Banco já convertido; nada a fazer.");
    process.exit(0);
  }
  if (!state!.old || state!.new)
    throw new Error("Banco em estado inesperado: precisa ter transactions e não ter entries.");

  await sql.begin(async (tx) => {
    await tx`alter table transactions rename to entries`;
    await tx`alter type transaction_direction rename to entry_direction`;
    await tx`alter type transaction_category rename to entry_category`;
    for (const table of ["fee_coverages", "attachments", "aci_payments"]) {
      await tx`alter table ${tx(table)} rename column transaction_id to entry_id`;
    }
    for (const c of await tx`select conrelid::regclass::text as tbl, conname from pg_constraint where connamespace = 'public'::regnamespace and conname like '%transaction%'`) {
      await tx`alter table ${tx(c.tbl)} rename constraint ${tx(c.conname)} to ${tx(renamed(c.conname))}`;
    }
    for (const i of await tx`select indexname from pg_indexes where schemaname = 'public' and indexname like '%transaction%'`) {
      await tx`alter index ${tx(i.indexname)} rename to ${tx(renamed(i.indexname))}`;
    }

    await tx`create type entry_origin as enum ('manual', 'transfer', 'monthly_fee', 'aci')`;
    await tx`alter table entries add column origin entry_origin not null default 'manual'`;
    await tx`update entries set origin = 'transfer' where transfer_id is not null`;
    await tx`update entries set origin = 'monthly_fee' where category = 'monthly_fee'`;
    await tx`update entries set origin = 'aci' where id in (select entry_id from aci_payments)`;
    await tx`update audit_logs set entity = 'entry' where entity = 'transaction'`;

    // As migrações antigas saem do registro do drizzle; fica só a 0000_init, que descreve o esquema já convertido.
    await tx`delete from drizzle.__drizzle_migrations`;
    await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${hash}, ${init.when})`;
  });

  const origins = await sql`select origin, count(*)::int as n from entries group by 1 order by 1`;
  console.log("Convertido. Lançamentos por origem:", Object.fromEntries(origins.map((o) => [o.origin, o.n])));
} finally {
  await sql.end();
}
