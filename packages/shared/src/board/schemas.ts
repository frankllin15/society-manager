import { z } from "zod";

// Formato da entrada: valida o formulário no front e a requisição na API.

export const mandateRoles = [
  "president",
  "vice_president",
  "first_secretary",
  "second_secretary",
  "treasurer",
] as const;
export type MandateRole = (typeof mandateRoles)[number];

export const roleLabels: Record<MandateRole, string> = {
  president: "Presidente",
  vice_president: "Vice-presidente",
  first_secretary: "1º Secretário",
  second_secretary: "2º Secretário",
  treasurer: "Tesoureiro",
};

/** Inclusão de alguém na diretoria (qualquer membro da diretoria pode incluir). */
// Pela pessoa do cadastro que já tem acesso (personId) ou, como antes, pelo e-mail (entra pelo link no e-mail).
export const boardMemberSchema = z
  .object({
    personId: z.uuid().optional(),
    email: z.string().trim().toLowerCase().pipe(z.email("E-mail inválido")).optional(),
    role: z.enum(mandateRoles),
    year: z.number().int().min(2000).max(2100),
  })
  .refine((b) => !!b.personId !== !!b.email, { message: "Escolha a pessoa", path: ["personId"] });
export type BoardMemberInput = z.infer<typeof boardMemberSchema>;
