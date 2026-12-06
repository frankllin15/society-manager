import { isTransfer } from "./cash-book";
import type { EntryCategory, EntryInput, EntryOrigin } from "./schemas";

export type EntryField = keyof EntryInput;
/** Motivo de recusa: o lançamento só muda na tela da origem dele. */
export type EntryBlock = "use_monthly_fees" | "use_transfer" | "use_aci";

export interface EntryPolicy {
  /** Campos que o Caixa pode alterar. */
  editable: readonly EntryField[];
  canSplit: boolean;
  canDelete: boolean;
  /** Recusa para o que não está liberado; null no lançamento manual. */
  managedBy: EntryBlock | null;
}

const allFields: readonly EntryField[] = [
  "date",
  "description",
  "category",
  "amount",
  "accountId",
  "personId",
  "thirdParty",
  "activityId",
  "grantId",
  "customCategoryId",
];

const policies: Record<EntryOrigin, EntryPolicy> = {
  manual: { editable: allFields, canSplit: true, canDelete: true, managedBy: null },
  // As duas pernas mudam juntas; a categoria só muda apagando e lançando de novo.
  transfer: {
    editable: ["date", "description", "amount", "accountId", "activityId", "grantId"],
    canSplit: false,
    canDelete: true,
    managedBy: "use_transfer",
  },
  // Os meses pagos ficam ligados ao lançamento: excluir libera os meses, mas não dá para virar outra categoria.
  monthly_fee: {
    editable: allFields.filter((f) => f !== "category"),
    canSplit: false,
    canDelete: true,
    managedBy: "use_monthly_fees",
  },
  // Os números ficaram gravados na ACI: só as ligações mudam no Caixa; desfazer é na tela da ACI (leva as partes junto).
  // Dividir vale: parte paga com a verba, parte com o caixa.
  aci: { editable: ["activityId", "grantId"], canSplit: true, canDelete: false, managedBy: "use_aci" },
};

/** O que o Caixa pode fazer com um lançamento, conforme a origem dele. */
export const entryPolicy = (origin: EntryOrigin): EntryPolicy => policies[origin];

/** Categoria que um lançamento dessa origem pode ter; null quando pode. */
export function categoryProblem(origin: EntryOrigin, category: EntryCategory): EntryBlock | null {
  if (origin === "manual")
    return category === "monthly_fee" ? "use_monthly_fees" : isTransfer(category) ? "use_transfer" : null;
  if (origin === "transfer") return isTransfer(category) ? null : "use_transfer";
  if (origin === "monthly_fee") return category === "monthly_fee" ? null : "use_monthly_fees";
  return category === "federation_dues" ? null : "use_aci";
}

/** Recusa para uma alteração feita pelo Caixa; null quando pode. */
export function entryChangeProblem(origin: EntryOrigin, changes: Partial<EntryInput>): EntryBlock | null {
  const { editable, managedBy } = entryPolicy(origin);
  const touched = (Object.keys(changes) as EntryField[]).filter((k) => changes[k] !== undefined);
  if (managedBy && touched.some((k) => !editable.includes(k))) return managedBy;
  return changes.category ? categoryProblem(origin, changes.category) : null;
}
