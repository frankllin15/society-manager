import { z } from "zod";
import { mandateRoles } from "../board/schemas";
import { isoDate } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

// ---------- Votação ----------
const electionName = z.string().trim().min(1, "Informe o nome").max(120, "Até 120 caracteres");
export const electionCreateSchema = z.object({
  name: electionName,
  referenceDate: isoDate,
  copyFrom: z.uuid().nullable().optional(),
});
export type ElectionCreateInput = z.infer<typeof electionCreateSchema>;
export const electionUpdateSchema = z.object({ name: electionName.optional(), referenceDate: isoDate.optional() });
export type ElectionUpdateInput = z.infer<typeof electionUpdateSchema>;
export const electionOfficeSchema = z.object({
  name: electionName,
  position: z.number().int().min(1).max(99).optional(),
  rule: z.enum(["absolute", "simple"]),
  maxNominations: z.number().int("Número inválido").min(0, "Mínimo 0").max(50, "Máximo 50"),
  mandateRole: z.enum(mandateRoles).nullable().optional(),
});
export type ElectionOfficeInput = z.infer<typeof electionOfficeSchema>;
export const electionVoterUpdateSchema = z.object({
  present: z.boolean().optional(),
  canBeElected: z.boolean().optional(),
});
export type ElectionVoterUpdateInput = z.infer<typeof electionVoterUpdateSchema>;
