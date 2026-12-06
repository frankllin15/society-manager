import { useQuery } from "@tanstack/react-query";
import { api, ok } from "./api";

// Consultas que várias telas da Sociedade usam: a chave fica num lugar só (como useElection em elections/layout.tsx).

export const usePeople = (orgId: string) =>
  useQuery({
    queryKey: ["orgs", orgId, "people"],
    queryFn: () => ok(api.orgs[":orgId"].people.$get({ param: { orgId } })),
  });

/** As Contas em uso; com `all`, também as desativadas (para nomes de lançamentos antigos e a tela de Contas). */
export const useAccounts = (orgId: string, all = false) =>
  useQuery({
    queryKey: ["orgs", orgId, "accounts"],
    queryFn: () => ok(api.orgs[":orgId"].accounts.$get({ param: { orgId } })),
    select: all ? undefined : (rows) => rows.filter((a) => !a.archivedAt),
  });

/** Categorias próprias da sociedade (nome sobre uma categoria fixa). */
export const useCustomCategories = (orgId: string) =>
  useQuery({
    queryKey: ["orgs", orgId, "custom-categories"],
    queryFn: () => ok(api.orgs[":orgId"]["custom-categories"].$get({ param: { orgId } })),
  });

const byYear = (year: number) => ({ query: { year: String(year) } });

/** O Caixa do ano inteiro, cada linha com o Saldo depois dela. */
export const useEntries = (orgId: string, year: number, enabled = true) =>
  useQuery({
    queryKey: ["orgs", orgId, "entries", year],
    enabled,
    queryFn: () => ok(api.orgs[":orgId"].entries.$get({ param: { orgId }, ...byYear(year) })),
  });

export const useClosings = (orgId: string, year: number) =>
  useQuery({
    queryKey: ["orgs", orgId, "closings", year],
    queryFn: () => ok(api.orgs[":orgId"].closings.$get({ param: { orgId }, ...byYear(year) })),
  });

export const useActivities = (orgId: string, year: number) =>
  useQuery({
    queryKey: ["orgs", orgId, "activities", year],
    queryFn: () => ok(api.orgs[":orgId"].activities.$get({ param: { orgId }, ...byYear(year) })),
  });

export const useGrants = (orgId: string, year: number) =>
  useQuery({
    queryKey: ["orgs", orgId, "grants", year],
    queryFn: () => ok(api.orgs[":orgId"].grants.$get({ param: { orgId }, ...byYear(year) })),
  });
