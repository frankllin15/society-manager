// Uso: bun run backup   (BACKUP_DIR muda a pasta de destino; BACKUP_KEEP quantos guardar)
import { backup } from "./backup-lib";

try {
  const { dir, tables, files } = await backup();
  console.log(`Backup criado em ${dir}: ${tables} tabelas, ${files} comprovantes.`);
} catch (err) {
  console.error(`Backup NÃO foi feito: ${(err as Error).message}`);
  process.exit(1);
}
