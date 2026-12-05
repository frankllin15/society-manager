import type { z } from "zod";
import { parseBRL } from "../money";
import { categoryProblem } from "./entry-policy";
import { type EntryCategory, type EntryInput, entryCategories, entrySchema } from "./schemas";

// O Lançamento manual enquanto é digitado (linha nova do Caixa e Lançamento rápido): o valor ainda é texto
// e os vínculos vazios são "". As duas telas criam pelo mesmo rascunho.

export type EntryDraft = {
  date: string;
  description: string;
  category: EntryCategory;
  amount: string;
  accountId: string;
  personId: string;
  activityId: string;
  grantId: string;
};

/** Categorias do lançamento manual: mensalidade (precisa dos meses) e transferência (duas pernas) têm tela própria. */
export const manualCategories = Object.entries(entryCategories)
  .filter(([value]) => !categoryProblem("manual", value as EntryCategory))
  .map(([value, c]) => ({ value: value as EntryCategory, label: c.label, direction: c.direction }));

export const defaultCategory: Record<"in" | "out", EntryCategory> = { in: "donation", out: "purchase" };

export const blankDraft = (start: Pick<EntryDraft, "date" | "accountId"> & Partial<EntryDraft>): EntryDraft => ({
  description: "",
  category: defaultCategory.in,
  amount: "",
  personId: "",
  activityId: "",
  grantId: "",
  ...start,
});

/** Depois de lançar, mantém data, conta, categoria, atividade e verba: costuma ser uma série (ex.: compras do mesmo evento). */
export const draftAfterCreate = (d: EntryDraft): EntryDraft => ({ ...d, amount: "", description: "", personId: "" });

/** O primeiro problema de um formulário de valor, em texto para a tela. */
export function entryIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue?.path[0] === "amount" && issue.code === "invalid_type"
    ? "Informe o valor (ex.: 25,50)."
    : (issue?.message ?? "Dados inválidos.");
}

export function toEntryInput(d: EntryDraft): { input: EntryInput } | { error: string } {
  const parsed = entrySchema.safeParse({
    ...d,
    amount: parseBRL(d.amount),
    personId: d.personId || null,
    activityId: d.activityId || null,
    grantId: d.grantId || null,
  });
  return parsed.success ? { input: parsed.data } : { error: entryIssue(parsed.error) };
}
