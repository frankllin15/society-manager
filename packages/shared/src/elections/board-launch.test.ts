import { expect, test } from "bun:test";
import { boardStatus } from "./board-launch";

const board = [
  { userId: "u1", personId: "p1", role: "president" as const },
  { userId: null, personId: "p3", role: "vice_president" as const },
];

test("an elected person enters the Diretoria with a free role, with or without access", () => {
  expect(boardStatus(undefined, board, "treasurer")).toBe("no_person");
  expect(boardStatus({ id: "p1", userId: "u1" }, board, "treasurer")).toBe("already_in_board");
  expect(boardStatus({ id: "p3", userId: null }, board, "treasurer")).toBe("already_in_board");
  expect(boardStatus({ id: "p2", userId: "u2" }, board, "president")).toBe("role_taken");
  expect(boardStatus({ id: "p2", userId: "u2" }, board, "treasurer")).toBe("ok");
  expect(boardStatus({ id: "p4", userId: null }, board, "treasurer")).toBe("ok");
});
