// Uso:
//   bun run restore backups/AAAAMMDD_HHMMSS --test   restaura num banco separado e compara (não mexe em nada)
//   bun run restore backups/AAAAMMDD_HHMMSS --yes    SUBSTITUI o banco e os comprovantes atuais pelos do backup
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { backup, counts, recreateDatabase, replaceStorage, restoreDatabase } from "./backup-lib";

const [dirArg, ...flags] = process.argv.slice(2);
const dir = dirArg ? resolve(dirArg) : "";
if (
  !dir ||
  !(await stat(`${dir}/db.dump`).then(
    () => true,
    () => false,
  ))
) {
  console.error("Informe a pasta de um backup (com db.dump). Ex.: bun run restore backups/20261112_160000 --test");
  process.exit(1);
}

try {
  if (flags.includes("--test")) {
    await recreateDatabase("restore_check");
    await restoreDatabase(dir, "restore_check", false);
    console.log("Backup restaurado num banco de teste (restore_check). Comparação:");
    console.log("  backup:", await counts("restore_check"));
    console.log("  atual: ", await counts("society_manager"));
  } else if (flags.includes("--yes")) {
    // Antes de substituir, guarda o estado atual: se o backup escolhido estiver errado, dá para voltar.
    const safety = await backup();
    console.log(`Backup de segurança do estado atual: ${safety.dir}`);
    await restoreDatabase(dir, "society_manager", true);
    await replaceStorage(dir);
    console.log("Banco e comprovantes restaurados:", await counts("society_manager"));
    console.log("Reinicie a API (bun run dev / bun run instance) para ela reconectar.");
  } else {
    console.error("Restaurar substitui todos os dados atuais. Use --test para conferir ou --yes para confirmar.");
    process.exit(1);
  }
} catch (err) {
  console.error(`Restauração falhou: ${(err as Error).message}`);
  process.exit(1);
}
