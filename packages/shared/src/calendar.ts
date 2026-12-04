// As regras de data que dependem de hoje, num lugar só (ver Data de corte, Vencido e Diretoria no GLOSSARY.md).
// Todas recebem hoje (AAAA-MM-DD) em vez de ler o relógio: quem chama passa today(), os testes passam a data que quiserem.

const yearOf = (date: string) => Number(date.slice(0, 4));
const monthOf = (date: string) => Number(date.slice(5, 7));

/** Data de corte padrão: hoje no ano atual; 31 de dezembro nos outros anos. */
export const cutoffDate = (year: number, today: string) => (year === yearOf(today) ? today : `${year}-12-31`);

/** Último mês (1 a 12) cuja Contribuição já venceu: o mês vence no seu primeiro dia. Ano passado, 12; ano futuro, 0. */
export function lastDueMonth(year: number, today: string): number {
  if (year < yearOf(today)) return 12;
  if (year > yearOf(today)) return 0;
  return monthOf(today);
}

/** Meses do ano que já terminaram: no ano atual, até o mês passado; em anos anteriores, todos. */
export function finishedMonths(year: number, today: string): number[] {
  const last = year < yearOf(today) ? 12 : year > yearOf(today) ? 0 : monthOf(today) - 1;
  return Array.from({ length: last }, (_, i) => i + 1);
}

/** Anos em que a Diretoria pode mudar: a do ano atual e a eleita para o próximo (a eleição é em outubro). */
export const boardYears = (today: string) => [yearOf(today), yearOf(today) + 1];
export const isBoardYear = (year: number, today: string) => boardYears(today).includes(year);
