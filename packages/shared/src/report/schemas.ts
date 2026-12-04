import { z } from "zod";
import { optionalLongText } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

/** Textos livres do relatório anual. */
export const reportTextsSchema = z.object({
  goals: optionalLongText(20_000),
  closing: optionalLongText(20_000),
});
export type ReportTextsInput = z.infer<typeof reportTextsSchema>;
