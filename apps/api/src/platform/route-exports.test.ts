import { expect, test } from "bun:test";
import { sourceFiles } from "./test-fixture";

// Arquivo de rota é só o adapter HTTP: valida, chama o module do assunto e responde (ADR 0005).
test("route files export only their Hono routes", () => {
  const routeFiles = sourceFiles().filter((f) => f.path.endsWith(".routes.ts"));
  expect(routeFiles.length).toBeGreaterThan(20);
  const strays = routeFiles.flatMap((f) => [
    ...[...f.text.matchAll(/^export\s+(?:async\s+)?(?:const|let|function|class|type|interface|enum)\s+(\w+)/gm)]
      .map((m) => m[1]!)
      .filter((name) => !name.endsWith("Routes"))
      .map((name) => `${f.path}: ${name}`),
    ...[...f.text.matchAll(/^export\s*(?:\{|\*|default)/gm)].map(() => `${f.path}: export sem nome`),
  ]);
  expect(strays).toEqual([]);
});

// Consulta, regra e gravação moram no module do assunto (x.routes.ts chama x.ts), nunca na rota.
test("route files do not touch the database", () => {
  const routeFiles = sourceFiles().filter((f) => f.path.endsWith(".routes.ts"));
  const touching = routeFiles
    .filter((f) => /from "(@sm\/db|drizzle-orm[^"]*|[./]*platform\/db)"/.test(f.text))
    .map((f) => f.path);
  expect(touching).toEqual([]);
});
