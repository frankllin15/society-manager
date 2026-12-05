import { fold } from "../format";
// Regra dos filtros por coluna do Caixa (usada pela tela; aqui para ser testada sozinha).
// Filtros por coluna. "" = todos; NONE = lançamentos sem pessoa/atividade/verba.
export const NONE = "__sem__";
export type CashFilters = {
  text: string;
  category: string;
  direction: "" | "in" | "out";
  account: string;
  person: string;
  activity: string;
  grant: string;
  receipt: "" | "with" | "without";
};
export const noFilters: CashFilters = {
  text: "",
  category: "",
  direction: "",
  account: "",
  person: "",
  activity: "",
  grant: "",
  receipt: "",
};
const byLink = (wanted: string, value: string | null) => !wanted || (wanted === NONE ? !value : value === wanted);
export function matchesFilters(
  t: {
    description: string;
    category: string;
    direction: "in" | "out";
    accountId: string;
    personId: string | null;
    activityId: string | null;
    grantId: string | null;
    attachments: unknown[];
  },
  f: CashFilters,
) {
  return (
    (!f.text || fold(t.description).includes(fold(f.text.trim()))) &&
    (!f.category || t.category === f.category) &&
    (!f.direction || t.direction === f.direction) &&
    (!f.account || t.accountId === f.account) &&
    byLink(f.person, t.personId) &&
    byLink(f.activity, t.activityId) &&
    byLink(f.grant, t.grantId) &&
    (!f.receipt || (f.receipt === "with") === t.attachments.length > 0)
  );
}
