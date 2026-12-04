import { z } from "zod";
import { cents, isoDate, optionalLongText } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

/** Verba do Conselho: valor aprovado para uma finalidade; os lançamentos ligados mostram a execução. */
export const grantSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  purpose: z.string().trim().min(3, "Descreva a finalidade da verba").max(200),
  approvedAmount: cents.positive("Informe o valor aprovado"),
  approvedOn: isoDate.nullable().optional(),
  notes: optionalLongText(2_000),
});
export type GrantInput = z.infer<typeof grantSchema>;
