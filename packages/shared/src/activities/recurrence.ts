import { dateRange, formatDate } from "../format";

// Atividade recorrente: um encontro por semana, no dia da semana da data de início, até a data de término
// (ou até o fim daquele ano, quando não tem término). As demais acontecem de startDate a endDate.

export interface Schedule {
  startDate: string;
  endDate: string | null;
  recurring: boolean;
}

const dayMs = 86_400_000;
const toDays = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / dayMs;
const fromDays = (n: number) => new Date(n * dayMs).toISOString().slice(0, 10);

/** Último dia em que a atividade acontece. */
export const lastDay = (a: Schedule) => a.endDate ?? (a.recurring ? `${a.startDate.slice(0, 4)}-12-31` : a.startDate);

/** A atividade acontece neste dia? */
export function occursOn(a: Schedule, date: string): boolean {
  if (date < a.startDate || date > lastDay(a)) return false;
  return !a.recurring || (toDays(date) - toDays(a.startDate)) % 7 === 0;
}

/** Dias de encontro da recorrente, do início até `until` (inclusive). */
export function meetingDates(a: Schedule, until: string): string[] {
  if (!a.recurring) return [];
  const end = Math.min(toDays(lastDay(a)), toDays(until));
  const dates: string[] = [];
  for (let d = toDays(a.startDate); d <= end; d += 7) dates.push(fromDays(d));
  return dates;
}

/** Próximo dia (a partir de `from`) em que a atividade acontece ou ainda está acontecendo; null quando já passou. */
export function nextOccurrence(a: Schedule, from: string): string | null {
  if (lastDay(a) < from) return null;
  if (!a.recurring || from <= a.startDate) return a.startDate;
  const since = toDays(from) - toDays(a.startDate);
  const next = fromDays(toDays(from) + ((7 - (since % 7)) % 7));
  return next <= lastDay(a) ? next : null;
}

/** Texto de "Próximas atividades": o período ou, na recorrente, o próximo encontro; com o horário, quando há. */
export function upcomingWhen(a: Schedule & { startTime: string | null; nextDate: string }) {
  const time = a.startTime ? `, ${a.startTime.replace(":", "h")}` : "";
  return a.recurring ? `${formatDate(a.nextDate)}${time} (semanal)` : `${dateRange(a.startDate, a.endDate)}${time}`;
}
