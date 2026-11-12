import { useQuery } from "@tanstack/react-query";
import { api } from "../api";

export function HomePage() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async () => (await api.health.$get()).json(),
  });

  return (
    <main>
      <h1>Gestão da Sociedade</h1>
      <p>Status da API: {health.isPending ? "verificando…" : health.data?.status ?? "indisponível"}</p>
    </main>
  );
}
