import { describe, expect, test } from "bun:test";
import { refusalMessage } from "./refusals";

describe("refusalMessage", () => {
  test("a recusa simples tem o seu texto", () => {
    expect(refusalMessage({ error: "role_taken" })).toStartWith("Este cargo já tem alguém");
  });

  test("a recusa com dados monta o texto com eles", () => {
    expect(refusalMessage({ error: "month_closed", month: "03/2026" })).toStartWith("O mês 03/2026 está fechado.");
    expect(refusalMessage({ error: "fee_already_paid", details: ["Ana (jan/2026)", "Ana (fev/2026)"] })).toBe(
      "Já está pago: Ana (jan/2026), Ana (fev/2026).",
    );
    expect(refusalMessage({ error: "notice", message: "Feche as indicações antes." })).toBe(
      "Feche as indicações antes.",
    );
  });

  test("o que não é recusa conhecida fica sem texto", () => {
    expect(refusalMessage({ error: "toString" })).toBeUndefined();
    expect(refusalMessage({ error: { issues: [] } })).toBeUndefined();
    expect(refusalMessage(null)).toBeUndefined();
  });
});
