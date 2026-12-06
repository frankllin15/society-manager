import { useAccounts, useActivities, useGrants, usePeople } from "../app/queries";

type Option = { value: string; label: string };
const withNone = (options: Option[]) => [{ value: "", label: "—" }, ...options];

/** Contas, pessoas, atividades e verbas do ano, como opções de lista e nomes por id: o que um Lançamento pode apontar. */
export function useCashLookups(orgId: string, year: number) {
  const accounts = useAccounts(orgId);
  const allAccounts = useAccounts(orgId, true);
  const people = usePeople(orgId);
  const activities = useActivities(orgId, year);
  const grants = useGrants(orgId, year);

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
    accountName: names((allAccounts.data ?? []).map((a) => ({ value: a.id, label: a.name }))),
    personName: names(personOptions),
    activityName: names(activityOptions),
    grantName: names(grantOptions),
  };
}
