import { z } from "zod";
import { cents, isoDate } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

/** Pagamento de mensalidade: um lançamento no caixa ligado aos meses e pessoas que ele cobre. */
export const feePaymentSchema = z.object({
  date: isoDate,
  accountId: z.uuid("Escolha a conta"),
  amount: cents.positive("O valor precisa ser maior que zero"),
  year: z.number().int().min(2000).max(2100),
  coverages: z
    .array(
      z.object({
        personId: z.uuid(),
        // Ano do período, quando o pagamento cobre outro ano (ex.: dezembro e janeiro no mesmo PIX); sem ele, vale o ano do pagamento.
        year: z.number().int().min(2000).max(2100).optional(),
        // 1 a 12 na mensalidade; 0 (ANNUAL_PERIOD) na anuidade.
        months: z.array(z.number().int().min(0).max(12)).min(1, "Marque pelo menos um mês"),
      }),
    )
    .min(1, "Escolha quem está pagando"),
  description: z.string().trim().max(200).optional(),
});
export type FeePaymentInput = z.infer<typeof feePaymentSchema>;
