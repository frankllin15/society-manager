import { expect, test } from "bun:test";
import { membershipRoll } from "./roll";

// Ana: ativa desde 10/03/2024 e cooperadora a partir de 01/07/2024 (mesmo dia fecha um e abre o outro).
// Bia: cooperadora que saiu em 15/05/2024. Caio: ativo até 01/02/2024 (exclusive).
const roll = membershipRoll([
  { personId: "ana", type: "active", enrolledAt: "2024-03-10", leftAt: "2024-07-01" },
  { personId: "ana", type: "cooperating", enrolledAt: "2024-07-01", leftAt: null },
  { personId: "bia", type: "cooperating", enrolledAt: "2020-01-01", leftAt: "2024-05-15" },
  { personId: "caio", type: "active", enrolledAt: "2020-01-01", leftAt: "2024-02-01" },
]);

test("a Vínculo counts from the day of entry (inclusive) to the day of leaving (exclusive)", () => {
  expect(roll.typeOn("ana", "2024-03-09")).toBeNull();
  expect(roll.typeOn("ana", "2024-03-10")).toBe("active");
  expect(roll.typeOn("ana", "2024-06-30")).toBe("active");
  expect(roll.typeOn("ana", "2024-07-01")).toBe("cooperating");
  expect(roll.typeOn("bia", "2024-05-15")).toBeNull();
  expect(roll.typeOn("ninguem", "2024-05-15")).toBeNull();
});

test("the Rol on a date lists each Sócio with their type, and the Sócios ativos apart", () => {
  expect(roll.typesOn("2024-01-31")).toEqual({ bia: "cooperating", caio: "active" });
  expect(roll.typesOn("2024-04-01")).toEqual({ ana: "active", bia: "cooperating" });
  expect([...roll.activeOn("2024-01-31")]).toEqual(["caio"]);
  expect([...roll.activeOn("2024-08-01")]).toEqual([]);
});

test("active months count every month with at least one active day", () => {
  expect(roll.activeMonths("ana", 2024)).toEqual([3, 4, 5, 6]);
  expect(roll.activeMonths("caio", 2024)).toEqual([1]);
  expect(roll.activeMonths("bia", 2024)).toEqual([]);
});
