import { expect, test } from "bun:test";
import { periodLabel } from "./fees/contributions";
import { dateRange, formatDate, monthNames, plural } from "./format";

test("formatDate reads the date part of a date or a timestamp", () => {
  expect(formatDate("2026-03-05")).toBe("05/03/2026");
  expect(formatDate("2026-03-05T23:30:00.000Z")).toBe("05/03/2026");
});

test("dateRange shows one day when there is no end or it ends the same day", () => {
  expect(dateRange("2026-03-05", null)).toBe("05/03/2026");
  expect(dateRange("2026-03-05", "2026-03-05")).toBe("05/03/2026");
  expect(dateRange("2026-03-05", "2026-03-07")).toBe("05/03/2026 a 07/03/2026");
});

test("plural keeps the number and picks the word", () => {
  expect(plural(0, "sócio", "sócios")).toBe("0 sócios");
  expect(plural(1, "sócio", "sócios")).toBe("1 sócio");
  expect(plural(2, "sócio", "sócios")).toBe("2 sócios");
});

test("months are named once, and the fee periods abbreviate them", () => {
  expect(monthNames).toHaveLength(12);
  expect(monthNames.map((_, i) => periodLabel(i + 1))).toEqual([
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ]);
});
