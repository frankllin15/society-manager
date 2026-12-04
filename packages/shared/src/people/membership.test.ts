import { expect, test } from "bun:test";
import { membershipChange, membershipLeave, membershipOn, openMembership } from "./membership";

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
  expect(membershipChange(typed, "cooperating", "2025-10-01")).toEqual({ kind: "refuse", code: "membership_date_conflict" });
  expect(membershipChange([cooperating], "active", "2025-10-31")).toEqual({ kind: "refuse", code: "membership_date_conflict" });
});

test("leaving closes the open Vínculo only after its first day", () => {
  expect(membershipLeave(typed, "2026-01-01")).toEqual({ kind: "close", open: active });
  expect(membershipLeave(typed, "2025-11-01")).toEqual({ kind: "refuse", code: "membership_date_conflict" });
  expect(membershipLeave([cooperating], "2026-01-01")).toEqual({ kind: "refuse", code: "not_found" });
});
