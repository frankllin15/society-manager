import { expect, test } from "bun:test";
import { boardYears, cutoffDate, finishedMonths, isBoardYear, lastDueMonth } from "./calendar";

test("Data de corte: hoje no ano atual, 31/12 nos outros", () => {
  expect(cutoffDate(2026, "2026-12-04")).toBe("2026-12-04");
  expect(cutoffDate(2025, "2026-12-04")).toBe("2025-12-31");
  expect(cutoffDate(2027, "2026-12-04")).toBe("2027-12-31");
});

test("o mês vence no primeiro dia: em 1º de janeiro, janeiro já venceu", () => {
  expect(lastDueMonth(2026, "2026-01-01")).toBe(1);
  expect(lastDueMonth(2025, "2026-01-01")).toBe(12);
  expect(lastDueMonth(2027, "2026-12-31")).toBe(0);
});

test("meses terminados: até o mês passado no ano atual", () => {
  expect(finishedMonths(2026, "2026-01-15")).toEqual([]);
  expect(finishedMonths(2026, "2026-03-01")).toEqual([1, 2]);
  expect(finishedMonths(2025, "2026-03-01")).toHaveLength(12);
  expect(finishedMonths(2027, "2026-03-01")).toEqual([]);
});

test("Diretoria: o ano atual e o próximo, virando em 1º de janeiro", () => {
  expect(boardYears("2026-12-31")).toEqual([2026, 2027]);
  expect([isBoardYear(2026, "2027-01-01"), isBoardYear(2028, "2027-01-01")]).toEqual([false, true]);
});
