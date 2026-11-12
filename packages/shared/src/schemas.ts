import { z } from "zod";

// Schemas compartilhados: validam o formulário no front e a requisição na API.

export const mandateRoles = ["president", "vice_president", "first_secretary", "second_secretary", "treasurer"] as const;
export type MandateRole = (typeof mandateRoles)[number];

export const roleLabels: Record<MandateRole, string> = {
  president: "Presidente",
  vice_president: "Vice-presidente",
  first_secretary: "1º Secretário",
  second_secretary: "2º Secretário",
  treasurer: "Tesoureiro",
};

const cents = z.number().int("Valor em centavos deve ser inteiro");

export const socialYearSchema = z.object({
  monthlyFee: cents.min(0, "A mensalidade não pode ser negativa"),
  minimumWage: cents.positive("Informe o salário mínimo do ano"),
  duesRateBps: z.number().int().min(0).max(10_000, "O percentual deve ficar entre 0% e 100%"),
  openingBalance: cents,
});
export type SocialYearInput = z.infer<typeof socialYearSchema>;

export const accountKinds = ["bank", "cash"] as const;
export const accountKindLabels: Record<(typeof accountKinds)[number], string> = {
  bank: "Conta bancária",
  cash: "Dinheiro em espécie",
};

export const accountSchema = z.object({
  name: z.string().trim().min(1, "Dê um nome para a conta").max(80),
  kind: z.enum(accountKinds),
});
export type AccountInput = z.infer<typeof accountSchema>;
