import { useQuery } from "@tanstack/react-query";
import { api, ok } from "../app/api";

// A grade de Contribuições do ano: a tela de Contribuições e a ficha da pessoa leem a mesma consulta.
export function useFeeGrid(orgId: string, year: number, enabled = true) {
  return useQuery({
    queryKey: ["orgs", orgId, "monthly-fees", year],
    enabled,
    queryFn: async () => {
      return ok(api.orgs[":orgId"]["monthly-fees"].$get({ param: { orgId }, query: { year: String(year) } }));
    },
  });
}
