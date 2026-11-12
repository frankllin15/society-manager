import { roleLabels } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api, apiError } from "../api";

const currentYear = new Date().getFullYear();

export function HomePage() {
  const mandates = useQuery({
    queryKey: ["me", "mandates"],
    queryFn: async () => {
      const res = await api.me.mandates.$get();
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  return (
    <main>
      <h1>Suas sociedades</h1>
      {mandates.isPending && <p>Carregando…</p>}
      {mandates.isError && <p role="alert">{mandates.error.message}</p>}
      {mandates.data?.length === 0 && (
        <p>Você ainda não tem mandato em nenhuma sociedade. Peça a alguém da diretoria para incluir você pela tela Diretoria.</p>
      )}
      <ul className="list-disc space-y-1 pl-5">
        {mandates.data?.map((m) => (
          <li key={`${m.organizationId}-${m.year}`}>
            {m.year === currentYear ? (
              <Link to="/orgs/$orgId" params={{ orgId: m.organizationId }}>{m.organizationName}</Link>
            ) : (
              m.organizationName
            )}{" "}
            · {roleLabels[m.role]} ({m.year})
          </li>
        ))}
      </ul>
    </main>
  );
}
