// Valores monetários sempre em centavos (inteiro) para evitar erro de ponto flutuante.
export type Cents = number;

export function formatBRL(cents: Cents): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Converte texto digitado no padrão brasileiro ("R$ 1.621,00", "1621", "12,5") em centavos. */
export function parseBRL(input: string): Cents | null {
  const text = input.replace(/R\$|\s/g, "");
  if (!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(text)) return null;
  const [int = "0", dec = ""] = text.replace(/\./g, "").split(",");
  const sign = int.startsWith("-") ? -1 : 1;
  return sign * (Math.abs(Number(int)) * 100 + Number(dec.padEnd(2, "0")));
}

/** Valor para preencher um campo: 162100 → "1.621,00" (o inverso de parseBRL). */
export function formatAmount(cents: Cents): string {
  return formatBRL(cents).replace(/R\$\s?/, "");
}

/** Pontos-base para texto de percentual: 250 → "2,5". */
export function formatPercent(bps: number): string {
  return (bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

/** Texto de percentual ("2", "2,5") para pontos-base. */
export function parsePercent(input: string): number | null {
  const text = input.replace(/%|\s/g, "");
  if (!/^\d+(,\d{1,2})?$/.test(text)) return null;
  const [int = "0", dec = ""] = text.split(",");
  return Number(int) * 100 + Number(dec.padEnd(2, "0"));
}
