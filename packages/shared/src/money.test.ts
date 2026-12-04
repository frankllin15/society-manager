import { expect, test } from "bun:test";
import { formatAmount, formatPercent, parseBRL, parsePercent } from "./money";

test("parseBRL accepts the formats people type", () => {
  expect(parseBRL("R$ 1.621,00")).toBe(162_100);
  expect(parseBRL("1621")).toBe(162_100);
  expect(parseBRL("12,5")).toBe(1_250);
  expect(parseBRL("0,07")).toBe(7);
  expect(parseBRL("-10,00")).toBe(-1_000);
  expect(parseBRL("1.000.000")).toBe(100_000_000);
});

test("parseBRL rejects ambiguous or invalid input", () => {
  expect(parseBRL("")).toBeNull();
  expect(parseBRL("12.5")).toBeNull();
  expect(parseBRL("1,234")).toBeNull();
  expect(parseBRL("abc")).toBeNull();
});

test("percent round-trips through basis points", () => {
  expect(parsePercent("2")).toBe(200);
  expect(parsePercent("2,5%")).toBe(250);
  expect(parsePercent("2.5")).toBeNull();
  expect(formatPercent(250)).toBe("2,5");
});

test("formatAmount fills a field that parseBRL reads back", () => {
  expect(formatAmount(162_100)).toBe("1.621,00");
  for (const cents of [0, 7, 1_250, 162_100, -500]) expect(parseBRL(formatAmount(cents))).toBe(cents);
});
