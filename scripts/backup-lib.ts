// Backup e restauração do banco (Postgres no Docker) e da pasta de comprovantes.
import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

export const root = resolve(import.meta.dir, "..");
export const storageDir = join(root, ".storage");
export const backupRoot = resolve(process.env.BACKUP_DIR ?? join(root, "backups"));
const keep = Number(process.env.BACKUP_KEEP ?? 14);
const pg = ["docker", "compose", "exec", "-T", "postgres"];

async function run(cmd: string[], options: { stdin?: Blob; stdout?: Blob } = {}) {
  const proc = Bun.spawn(cmd, {
    cwd: root,
    stdin: options.stdin ?? "ignore",
    stdout: options.stdout ?? "pipe",
    stderr: "pipe",
  });
  const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
  if (code !== 0) throw new Error(`${cmd.slice(4).join(" ")} falhou (${code}): ${err.trim()}`);
  return options.stdout ? "" : new Response(proc.stdout as ReadableStream).text();
}

const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);

/** Gera backups/AAAAMMDD_HHMMSS com db.dump (formato do pg_dump) e a pasta de comprovantes. */
export async function backup() {
  const dir = join(backupRoot, stamp());
  await mkdir(dir, { recursive: true });
  const dump = join(dir, "db.dump");
  await run([...pg, "pg_dump", "-U", "sm", "-d", "society_manager", "-Fc"], { stdout: Bun.file(dump) });

  // Confere o arquivo na hora: um backup que não abre é pior que nenhum, porque dá falsa segurança.
  const listing = await run([...pg, "pg_restore", "--list"], { stdin: Bun.file(dump) });
  const tables = listing.split("\n").filter((l) => l.includes(" TABLE DATA ")).length;
  if ((await stat(dump)).size === 0 || tables === 0) throw new Error("O arquivo do banco ficou vazio ou ilegível.");

  const hasStorage = await stat(storageDir).then(
    () => true,
    () => false,
  );
  if (hasStorage) await cp(storageDir, join(dir, "storage"), { recursive: true });
  const files = hasStorage
    ? (await readdir(join(dir, "storage"), { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).length
    : 0;

  await Bun.write(
    join(dir, "manifest.json"),
    JSON.stringify({ createdAt: new Date().toISOString(), tables, receiptFiles: files }, null, 2),
  );
  await prune();
  return { dir, tables, files };
}

/** Mantém só os backups mais recentes (BACKUP_KEEP, padrão 14). */
async function prune() {
  const dirs = (await readdir(backupRoot, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && /^\d{8}_\d{6}$/.test(d.name))
    .map((d) => d.name)
    .sort();
  for (const old of dirs.slice(0, Math.max(dirs.length - keep, 0)))
    await rm(join(backupRoot, old), { recursive: true, force: true });
}

/** Restaura o banco de um backup em `database`. Com clean, apaga antes o que existe nele. */
export async function restoreDatabase(dir: string, database: string, clean: boolean) {
  const flags = clean ? ["--clean", "--if-exists"] : [];
  await run([...pg, "pg_restore", "-U", "sm", "-d", database, "--no-owner", ...flags], {
    stdin: Bun.file(join(dir, "db.dump")),
  });
}

export async function recreateDatabase(database: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(database) || database === "society_manager")
    throw new Error("Nome de banco de teste inválido.");
  await run([...pg, "dropdb", "-U", "sm", "--if-exists", database]);
  await run([...pg, "createdb", "-U", "sm", database]);
}

export async function counts(database: string) {
  const sql =
    "select (select count(*) from organizations), (select count(*) from people), (select count(*) from entries), (select count(*) from attachments)";
  const [orgs, people, entries, attachments] = (
    await run([...pg, "psql", "-U", "sm", "-d", database, "-At", "-F", " ", "-c", sql])
  )
    .trim()
    .split(" ")
    .map(Number);
  return { orgs, people, entries, attachments };
}

export async function replaceStorage(dir: string) {
  await rm(storageDir, { recursive: true, force: true });
  const saved = join(dir, "storage");
  if (
    await stat(saved).then(
      () => true,
      () => false,
    )
  )
    await cp(saved, storageDir, { recursive: true });
  else await mkdir(storageDir, { recursive: true });
}
