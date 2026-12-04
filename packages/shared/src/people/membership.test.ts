import { expect, test } from "bun:test";
import { membershipOn, openMembership } from "./membership";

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
