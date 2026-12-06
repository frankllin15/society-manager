import { describe, expect, setSystemTime, test } from "bun:test";
import {
  membershipChange,
  membershipLeave,
  membershipOn,
  membershipStatus,
  openMembership,
  thisYear,
  today,
} from "./membership";

const history = [
  { id: "a", enrolledAt: "2023-02-25", leftAt: "2025-11-01" },
  { id: "b", enrolledAt: "2025-11-01", leftAt: null },
];

test("membershipOn picks the period that covers the date, switching on the change day", () => {
  expect(membershipOn(history, "2023-02-24")).toBeUndefined();
  expect(membershipOn(history, "2023-02-25")?.id).toBe("a");
  expect(membershipOn(history, "2025-10-31")?.id).toBe("a");
  expect(membershipOn(history, "2025-11-01")?.id).toBe("b");
});

test("openMembership is the one without an end date", () => {
  expect(openMembership(history)?.id).toBe("b");
  expect(openMembership([history[0]!])).toBeUndefined();
});

const cooperating = { id: "a", type: "cooperating", enrolledAt: "2023-02-25", leftAt: "2025-11-01" as string | null };
const active = { id: "b", type: "active", enrolledAt: "2025-11-01", leftAt: null as string | null };
const typed = [cooperating, active];

test("changing the type closes the open Vínculo and opens another on the same day", () => {
  expect(membershipChange(typed, "cooperating", "2026-03-01")).toEqual({ kind: "open", close: active });
  expect(membershipChange([], "active", "2026-03-01")).toEqual({ kind: "open", close: undefined });
});

test("on the open Vínculo's first day the change only fixes its type", () => {
  expect(membershipChange(typed, "cooperating", "2025-11-01")).toEqual({ kind: "fix", open: active });
});

test("the same type, or a date inside the recorded history, is refused", () => {
  expect(membershipChange(typed, "active", "2026-03-01")).toEqual({ kind: "refuse", code: "membership_unchanged" });
  expect(membershipChange(typed, "cooperating", "2025-10-01")).toEqual({
    kind: "refuse",
    code: "membership_date_conflict",
  });
  expect(membershipChange([cooperating], "active", "2025-10-31")).toEqual({
    kind: "refuse",
    code: "membership_date_conflict",
  });
});

test("leaving closes the open Vínculo only after its first day", () => {
  expect(membershipLeave(typed, "2026-01-01")).toEqual({ kind: "close", open: active });
  expect(membershipLeave(typed, "2025-11-01")).toEqual({ kind: "refuse", code: "membership_date_conflict" });
  expect(membershipLeave([cooperating], "2026-01-01")).toEqual({ kind: "refuse", code: "not_found" });
});

describe("membershipStatus", () => {
  const today = "2026-12-04";

  test("a saída marcada para depois mantém a pessoa como Sócio até lá", () => {
    const h = [{ type: "active" as const, enrolledAt: "2020-03-01", leftAt: "2027-01-01" }];
    expect(membershipStatus(h, today)).toEqual({ kind: "active", since: "2020-03-01", until: "2027-01-01" });
  });

  test("quem sai hoje já é desligado; mudar de tipo hoje já vale hoje", () => {
    expect(membershipStatus([{ type: "active", enrolledAt: "2020-03-01", leftAt: today }], today).kind).toBe("former");
    const changed = [
      { type: "active" as const, enrolledAt: "2020-03-01", leftAt: today },
      { type: "cooperating" as const, enrolledAt: today, leftAt: null },
    ];
    expect(membershipStatus(changed, today)).toEqual({ kind: "cooperating", since: today, until: null });
  });

  test("entrada futura não faz Sócio hoje", () => {
    const future = { type: "active" as const, enrolledAt: "2027-01-01", leftAt: null };
    expect(membershipStatus([future], today)).toEqual({ kind: "non_member", since: null, until: null });
    expect(
      membershipStatus([{ type: "cooperating", enrolledAt: "2019-01-01", leftAt: "2020-01-01" }, future], today).kind,
    ).toBe("former");
    expect(membershipStatus([], today).kind).toBe("non_member");
  });
});

test("today and this year follow Brasília, whatever the server time zone", () => {
  // 02h30 UTC do dia 1º é 23h30 do dia 31 em Brasília: ainda o ano velho.
  setSystemTime(new Date("2027-01-01T02:30:00Z"));
  expect(today()).toBe("2026-12-31");
  expect(thisYear()).toBe(2026);
  setSystemTime(new Date("2027-01-01T03:00:00Z"));
  expect(today()).toBe("2027-01-01");
  setSystemTime();
});
