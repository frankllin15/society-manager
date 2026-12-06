import type { MandateRole } from "../board/schemas";

// Lançar os eleitos na Diretoria do ano: a situação de cada um. Só os "ok" são lançados; quem não tem acesso
// entra no cargo do mesmo jeito e passa a entrar no sistema quando o acesso for gerado na ficha.
export type BoardStatus = "ok" | "no_person" | "already_in_board" | "role_taken";

export function boardStatus(
  person: { id: string; userId: string | null } | undefined,
  board: { userId: string | null; personId: string | null; role: MandateRole }[],
  role: MandateRole,
): BoardStatus {
  if (!person) return "no_person";
  if (board.some((m) => m.personId === person.id || (person.userId && m.userId === person.userId)))
    return "already_in_board";
  if (board.some((m) => m.role === role)) return "role_taken";
  return "ok";
}
