import { z } from "zod";
import { cents, isoDate } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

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
export const accountPatchSchema = accountSchema.partial().extend({ archived: z.boolean().optional() });

/** Origem do lançamento: onde ele foi criado e, por isso, onde pode ser alterado. */
export const entryOrigins = ["manual", "transfer", "monthly_fee", "aci"] as const;
export type EntryOrigin = (typeof entryOrigins)[number];

// Categorias fixas do caixa. A categoria define se é entrada ou saída.
export const entryCategories = {
  monthly_fee: { direction: "in", label: "Mensalidade / anuidade" },
  registration: { direction: "in", label: "Inscrição de evento" },
  donation: { direction: "in", label: "Doação / oferta" },
  council_grant: { direction: "in", label: "Verba do Conselho" },
  sale: { direction: "in", label: "Venda (camisas, etc.)" },
  interest: { direction: "in", label: "Rendimento da conta" },
  bank_fee: { direction: "out", label: "Tarifa bancária" },
  other_in: { direction: "in", label: "Outra entrada" },
  event_expense: { direction: "out", label: "Despesa de evento" },
  purchase: { direction: "out", label: "Compra" },
  reimbursement: { direction: "out", label: "Reembolso" },
  federation_dues: { direction: "out", label: "ACI (Federação)" },
  council_refund: { direction: "out", label: "Devolução ao Conselho" },
  third_party_payout: { direction: "out", label: "Repasse a terceiros" },
  other_out: { direction: "out", label: "Outra saída" },
  // Só pela rota de transferência, que cria as duas pernas juntas.
  transfer_out: { direction: "out", label: "Transferência (saída)" },
  transfer_in: { direction: "in", label: "Transferência (entrada)" },
} as const satisfies Record<string, { direction: "in" | "out"; label: string }>;

export type EntryCategory = keyof typeof entryCategories;
export const entryCategoryKeys = Object.keys(entryCategories) as [EntryCategory, ...EntryCategory[]];

export const entrySchema = z.object({
  date: isoDate,
  description: z.string().trim().min(1, "Descreva o lançamento").max(200),
  category: z.enum(entryCategoryKeys),
  amount: cents.positive("O valor precisa ser maior que zero"),
  accountId: z.uuid("Escolha a conta"),
  personId: z.uuid().nullable().optional(),
  /** Dinheiro que só passa pelo caixa (ex.: doações repassadas ao LAE): fica fora do resultado. */
  thirdParty: z.boolean().optional(),
  /** Atividade a que o lançamento pertence (ex.: compras do churrasco da plenária). */
  activityId: z.uuid().nullable().optional(),
  /** Verba do Conselho que este lançamento recebe, gasta ou devolve. */
  grantId: z.uuid().nullable().optional(),
  /** Categoria própria da sociedade; a API acerta a categoria fixa para a base dela. */
  customCategoryId: z.uuid().nullable().optional(),
});
export type EntryInput = z.infer<typeof entrySchema>;

/** Tipos de comprovante aceitos e tamanho máximo do arquivo. */
export const attachmentTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;
export const attachmentMaxBytes = 10 * 1024 * 1024;

/** Comprovante que já está em outro lugar (ex.: link do Drive dos anos anteriores). */
export const attachmentLinkSchema = z.object({
  entryId: z.uuid(),
  url: z.url({ protocol: /^https$/, error: "Use um link https" }),
  fileName: z.string().trim().min(1, "Dê um nome ao comprovante").max(120),
});
export type AttachmentLinkInput = z.infer<typeof attachmentLinkSchema>;

/** Transferência entre contas (ex.: depositar no banco o dinheiro em espécie). */
export const transferSchema = z
  .object({
    date: isoDate,
    fromAccountId: z.uuid("Escolha a conta de origem"),
    toAccountId: z.uuid("Escolha a conta de destino"),
    amount: cents.positive("O valor precisa ser maior que zero"),
    description: z.string().trim().max(200).optional(),
  })
  .refine((t) => t.fromAccountId !== t.toAccountId, {
    message: "As contas de origem e destino precisam ser diferentes",
    path: ["toAccountId"],
  });
export type TransferInput = z.infer<typeof transferSchema>;

/** Dividir um lançamento em partes (ex.: parte paga com a verba, parte com as inscrições). */
export const splitSchema = z.object({
  parts: z
    .array(
      z.object({
        amount: cents.positive("Cada parte precisa ter valor maior que zero"),
        grantId: z.uuid().nullable().optional(),
      }),
    )
    .min(2, "Divida em pelo menos duas partes")
    .max(10),
});
export type SplitInput = z.infer<typeof splitSchema>;

/** Categoria própria: o nome e a categoria fixa por baixo (que decide entrada/saída e o relatório da Federação). */
export const customCategorySchema = z.object({
  name: z.string().trim().min(2, "Dê um nome para a categoria").max(60),
  category: z.enum(entryCategoryKeys).refine((c) => c !== "monthly_fee" && !c.startsWith("transfer"), {
    message: "Mensalidade e transferência têm tela própria",
  }),
});
export type CustomCategoryInput = z.infer<typeof customCategorySchema>;

/** Mesma alteração em vários lançamentos de uma vez (ex.: ligar à atividade todas as compras do evento). Tudo ou nada. */
export const bulkEntrySchema = z.object({
  ids: z.array(z.uuid()).min(1, "Escolha os lançamentos").max(500),
  changes: entrySchema
    .pick({ category: true, customCategoryId: true, activityId: true, grantId: true })
    .partial()
    .refine((c) => Object.keys(c).length > 0, "Escolha o que mudar"),
});
export type BulkEntryInput = z.infer<typeof bulkEntrySchema>;
