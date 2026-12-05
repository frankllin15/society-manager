// Textos de data, mês e contagem como a tela e os relatórios mostram.

/** "2026-03-15" ou "2026-03-15T10:00:00Z" → "15/03/2026" (só a parte da data, sem fuso). */
export const formatDate = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** Período de uma atividade: um dia só quando não tem fim ou termina no mesmo dia. */
export const dateRange = (start: string, end: string | null) =>
  end && end !== start ? `${formatDate(start)} a ${formatDate(end)}` : formatDate(start);

/** Nomes dos meses, de janeiro (índice 0) a dezembro. */
export const monthNames = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

/** Contagem com a palavra no número certo: plural(1, "sócio", "sócios") → "1 sócio". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Texto sem acento, minúsculo e sem espaços sobrando: base de toda busca e comparação de nomes. */
export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
