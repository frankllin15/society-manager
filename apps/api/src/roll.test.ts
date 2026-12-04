import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// O Rol de sócios é o único jeito de ler Vínculos: assim "quem é sócio nesta data" tem uma regra só.
// people.ts fica de fora porque grava Vínculos e mostra o histórico na ficha da pessoa.
test("no code outside the Rol and the people routes reads memberships", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]));
  const allowed = [join("src", "roll.ts"), join("routes", "people.ts"), "test-fixture.ts"];
  const readers = files(import.meta.dir)
    .filter((p) => p.endsWith(".ts") && !p.endsWith(".test.ts") && !allowed.some((a) => p.endsWith(a)))
    .filter((p) => readFileSync(p, "utf8").includes("schema.memberships"));
  expect(readers).toEqual([]);
});
