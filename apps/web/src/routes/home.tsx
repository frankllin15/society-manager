import { membershipTypeLabels, roleLabels } from "@sm/shared";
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
  const memberships = useQuery({
    queryKey: ["me", "member"],
    queryFn: async () => {
      const res = await api.me.member.$get();
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const loading = mandates.isPending || memberships.isPending;
  const nothing = mandates.data?.length === 0 && memberships.data?.length === 0;

  return (
    <main>
      {loading && <p>Carregando…</p>}
      {mandates.isError && <p role="alert">{mandates.error.message}</p>}
      {nothing && (
        <p>
          Seu e-mail ainda não está ligado a nenhuma sociedade. Se você é sócio, peça à diretoria para cadastrar este e-mail na sua ficha. Se é da
          diretoria, peça para ser incluído na tela Diretoria.
        </p>
      )}

      {mandates.data && mandates.data.length > 0 && (
        <section aria-labelledby="board-title">
          <h1 id="board-title">Diretoria</h1>
          <ul className="list-disc space-y-1 pl-5">
            {mandates.data.map((m) => (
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
        </section>
      )}

      {memberships.data && memberships.data.length > 0 && (
        <section aria-labelledby="member-title">
          <h2 id="member-title">Área do sócio</h2>
          <ul className="list-disc space-y-1 pl-5">
            {memberships.data.map((m) => (
              <li key={m.organizationId}>
                <Link to="/member/$orgId" params={{ orgId: m.organizationId }}>{m.organizationName}</Link>
                {" · "}
                {m.people.map((p) => (p.membershipType ? membershipTypeLabels[p.membershipType] : "não sócio")).join(", ")}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
