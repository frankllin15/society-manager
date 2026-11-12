import { expect, test } from "bun:test";
import { personSchema } from "./schemas";

test("personSchema turns empty optional text into null", () => {
  const p = personSchema.parse({ fullName: "Maria da Silva", email: "", phone: "  ", disability: "" });
  expect(p).toMatchObject({ email: null, phone: null, disability: null });
});

test("personSchema rejects a bad email and a short name", () => {
  expect(personSchema.safeParse({ fullName: "Ma" }).success).toBe(false);
  expect(personSchema.safeParse({ fullName: "Maria da Silva", email: "x@" }).success).toBe(false);
});
