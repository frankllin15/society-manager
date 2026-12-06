import { type CustomCategory, categoryValue, type EntryCategory, entryCategories, manualCategories } from "@sm/shared";
import { useAccounts, useActivities, useCustomCategories, useGrants, usePeople } from "../app/queries";

type Option = { value: string; label: string; group?: string };
const withNone = (options: Option[]) => [{ value: "", label: "—" }, ...options];

/** Contas, pessoas, atividades e verbas do ano, como opções de lista e nomes por id: o que um Lançamento pode apontar. */
export function useCashLookups(orgId: string, year: number) {
  const accounts = useAccounts(orgId);
  const allAccounts = useAccounts(orgId, true);
  const people = usePeople(orgId);
  const activities = useActivities(orgId, year);
  const grants = useGrants(orgId, year);
  const customs = useCustomCategories(orgId);
  const customCategories: CustomCategory[] = customs.data ?? [];
  const customName = new Map(customCategories.map((c) => [c.id, c.name]));
  /** Opções de categoria: as próprias da sociedade primeiro, depois as fixas; com `direction`, só daquele lado. */
  const categoryChoices = (direction?: "in" | "out"): Option[] => [
    ...customCategories
      .filter((c) => !direction || entryCategories[c.category].direction === direction)
      .map((c) => ({ value: categoryValue(c.category, c.id), label: c.name, group: "Da sociedade" })),
    ...manualCategories
      .filter((c) => !direction || c.direction === direction)
      .map((c) => ({ value: c.value, label: c.label, group: c.direction === "in" ? "Entradas" : "Saídas" })),
  ];
  const categoryName = (category: EntryCategory, customCategoryId?: string | null) =>
    (customCategoryId && customName.get(customCategoryId)) || entryCategories[category].label;

  const accountOptions: Option[] = (accounts.data ?? []).map((a) => ({ value: a.id, label: a.name }));
  const personOptions = withNone((people.data ?? []).map((p) => ({ value: p.id, label: p.fullName })));
  const activityOptions = withNone((activities.data ?? []).map((a) => ({ value: a.id, label: a.title })));
  const grantOptions = withNone((grants.data ?? []).map((g) => ({ value: g.id, label: g.purpose })));
  const names = (options: Option[]) => new Map(options.map((o) => [o.value, o.label]));

  return {
    accounts,
    people,
    accountOptions,
    personOptions,
    activityOptions,
    grantOptions,
    customCategories,
    categoryChoices,
    categoryName,
    accountName: names((allAccounts.data ?? []).map((a) => ({ value: a.id, label: a.name }))),
    personName: names(personOptions),
    activityName: names(activityOptions),
    grantName: names(grantOptions),
  };
}
