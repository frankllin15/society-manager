import { expect, test } from "bun:test";
import { sourceFiles } from "./test-fixture";

// Arquivo de rota é só o adapter HTTP. Regra usada por outro assunto mora no módulo do assunto (ex.: board/mandates.ts).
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
