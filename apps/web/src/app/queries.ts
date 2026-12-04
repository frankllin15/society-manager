import { useQuery } from "@tanstack/react-query";
import { api, ok } from "./api";

// Consultas que várias telas da Sociedade usam: a chave fica num lugar só (como useElection em elections/layout.tsx).

export const usePeople = (orgId: string) =>
  useQuery({ queryKey: ["orgs", orgId, "people"], queryFn: () => ok(api.orgs[":orgId"].people.$get({ param: { orgId } })) });

export const useAccounts = (orgId: string) =>
  useQuery({ queryKey: ["orgs", orgId, "accounts"], queryFn: () => ok(api.orgs[":orgId"].accounts.$get({ param: { orgId } })) });
