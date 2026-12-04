import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Onde ficam os arquivos dos comprovantes. O Google Drive da sociedade fica em drive.ts.
// Só APIs do Node aqui: o front checa os tipos deste arquivo (cliente tipado) e não tem os tipos do Bun.
export interface StorageProvider {
  readonly name: "local" | "drive";
  /** Grava e devolve a referência guardada no banco. fileName é só para quem abrir a pasta (ex.: no Drive). */
  put(key: string, data: Blob, fileName?: string): Promise<string>;
  get(ref: string): Promise<Blob | null>;
  delete(ref: string): Promise<void>;
}

const defaultDir = () => process.env.STORAGE_DIR ?? fileURLToPath(new URL("../../../../.storage", import.meta.url));

/** Disco local (desenvolvimento e instância Docker, com volume). */
export function localStorage(baseDir = defaultDir()): StorageProvider {
  const root = resolve(baseDir);
  // A referência vem do banco, mas confere mesmo assim que não sai da pasta (ex.: "../").
  const pathOf = (ref: string) => {
    const full = resolve(root, ref);
    if (!full.startsWith(root + sep)) throw new Error("invalid storage ref");
    return full;
  };
  return {
    name: "local",
    async put(key, data) {
      const full = pathOf(key);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, new Uint8Array(await data.arrayBuffer()));
      return key;
    },
    async get(ref) {
      try {
        return new Blob([await readFile(pathOf(ref))]);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
    async delete(ref) {
      await rm(pathOf(ref), { force: true });
    },
  };
}

export const storage = localStorage();
export const storageKey = (orgId: string, id: string) => join(orgId, id).replaceAll("\\", "/");
