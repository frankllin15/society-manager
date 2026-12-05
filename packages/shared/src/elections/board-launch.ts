import type { MandateRole } from "../board/schemas";

// Lançar os eleitos na Diretoria do ano: a situação de cada um. Só os "ok" são lançados.
export type BoardStatus = "ok" | "no_person" | "no_access" | "already_in_board" | "role_taken";

export function boardStatus(
  person: { userId: string | null } | undefined,
  board: { userId: string; role: MandateRole }[],
  role: MandateRole,
): BoardStatus {
  if (!person) return "no_person";
  if (!person.userId) return "no_access";
  if (board.some((m) => m.userId === person.userId)) return "already_in_board";
  if (board.some((m) => m.role === role)) return "role_taken";
  return "ok";
}
