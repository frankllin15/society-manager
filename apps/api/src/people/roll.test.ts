import { expect, test } from "bun:test";
import { sourceFiles } from "../platform/test-fixture";

// O Rol de sócios é o único jeito de ler Vínculos: assim "quem é sócio nesta data" tem uma regra só.
// people.routes.ts fica de fora porque grava Vínculos e mostra o histórico na ficha da pessoa.
test("no code outside the Rol and the people routes reads memberships", () => {
  const allowed = ["people/roll.ts", "people/people.routes.ts", "platform/test-fixture.ts"];
  const readers = sourceFiles().filter((f) => !allowed.includes(f.path) && f.text.includes("schema.memberships"));
  expect(readers.map((f) => f.path)).toEqual([]);
});
