// Valores monetários sempre em centavos (inteiro) para evitar erro de ponto flutuante.
export type Cents = number;

export function formatBRL(cents: Cents): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
