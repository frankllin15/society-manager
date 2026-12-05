import { z } from "zod";
import { cents } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

/** Como os sócios ativos contribuem no ano (decidido em plenária). */
export const feeModels = ["monthly", "annual", "none"] as const;
export type FeeModel = (typeof feeModels)[number];
export const feeModelLabels: Record<FeeModel, string> = {
  monthly: "Mensalidade",
  annual: "Anuidade (% do salário mínimo)",
  none: "Sem cobrança",
};

export const socialYearSchema = z.object({
  feeModel: z.enum(feeModels).default("monthly"),
  monthlyFee: cents.min(0, "A mensalidade não pode ser negativa"),
  minimumWage: cents.positive("Informe o salário mínimo do ano"),
  duesRateBps: z.number().int().min(0).max(10_000, "O percentual deve ficar entre 0% e 100%"),
  openingBalance: cents,
});
export type SocialYearInput = z.infer<typeof socialYearSchema>;

/** Login: letras sem acento, números, ponto e sublinhado (regra do Better Auth), guardado em minúsculas. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_.]{3,30}$/,
    "O login deve ter de 3 a 30 letras (sem acento), números, ponto ou sublinhado. Ex.: ana.souza",
  );

/** Criar uma sociedade pelo link de criação: a sociedade, a primeira pessoa da diretoria e a senha dela. */
export const orgSetupSchema = z.object({
  organizationName: z.string().trim().min(3, "Informe o nome da sociedade").max(120),
  fullName: z.string().trim().min(3, "Informe seu nome completo").max(120),
  username: usernameSchema,
  email: z
    .email("E-mail inválido")
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(128),
});
export type OrgSetupInput = z.infer<typeof orgSetupSchema>;
