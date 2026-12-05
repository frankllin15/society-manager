import { describe, expect, test } from "bun:test";
import { blankDraft, draftAfterCreate, manualCategories, toEntryInput } from "./entry-draft";

const account = "11111111-1111-4111-8111-111111111111";
const activity = "22222222-2222-4222-8222-222222222222";

describe("rascunho de Lançamento", () => {
  test("só as categorias do lançamento manual", () => {
    const values = manualCategories.map((c) => c.value);
    expect(values).toContain("donation");
    expect(values).not.toContain("monthly_fee");
    expect(values).not.toContain("transfer_in");
  });

  test("depois de lançar mantém data, conta, categoria, atividade e verba", () => {
    const d = {
      ...blankDraft({ date: "2026-03-01", accountId: account }),
      category: "purchase" as const,
      amount: "10,00",
      description: "Lanche",
      personId: "p",
      activityId: activity,
    };
    expect(draftAfterCreate(d)).toEqual({ ...d, amount: "", description: "", personId: "" });
  });

  test("valor com vírgula vira centavos; vínculo vazio vira null", () => {
    const r = toEntryInput({
      ...blankDraft({ date: "2026-03-01", accountId: account }),
      description: "Oferta",
      amount: "25,50",
    });
    expect(r).toEqual({
      input: expect.objectContaining({ amount: 2550, personId: null, activityId: null, grantId: null }),
    });
  });

  test("sem valor, a mensagem pede o valor", () => {
    expect(toEntryInput({ ...blankDraft({ date: "2026-03-01", accountId: account }), description: "Oferta" })).toEqual({
      error: "Informe o valor (ex.: 25,50).",
    });
  });
});
