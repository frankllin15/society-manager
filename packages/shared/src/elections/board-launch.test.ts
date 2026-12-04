import { expect, test } from "bun:test";
import { boardStatus } from "./board-launch";

const board = [{ userId: "u1", role: "president" as const }];

test("an elected person enters the Diretoria only with access and a free role", () => {
  expect(boardStatus(undefined, board, "treasurer")).toBe("no_person");
  expect(boardStatus({ userId: null }, board, "treasurer")).toBe("no_access");
  expect(boardStatus({ userId: "u1" }, board, "treasurer")).toBe("already_in_board");
  expect(boardStatus({ userId: "u2" }, board, "president")).toBe("role_taken");
  expect(boardStatus({ userId: "u2" }, board, "treasurer")).toBe("ok");
});
