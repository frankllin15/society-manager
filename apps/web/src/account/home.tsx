import { membershipTypeLabels, roleLabels } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { api, ok } from "../app/api";
import { currentYear } from "../app/org-year";
import { EmptyState } from "../components/EmptyState";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

export function HomePage() {
  const mandates = useQuery({
    queryKey: ["me", "mandates"],
    queryFn: async () => {
      return ok(api.me.mandates.$get());
    },
  });
  const memberships = useQuery({
    queryKey: ["me", "member"],
    queryFn: async () => {
      return ok(api.me.member.$get());
    },
  });

  const loading = mandates.isPending || memberships.isPending;
  const nothing = mandates.data?.length === 0 && memberships.data?.length === 0;

  return (
    <main>
      <PageHeader title="Suas sociedades" description="Escolha a sociedade em que você vai trabalhar hoje." />
      <div className="grid gap-6">
        {loading && <Loading />}
        {mandates.isError && (
          <p role="alert" className="alert alert-error alert-soft">
            {mandates.error.message}
          </p>
        )}
        {nothing && (
          <EmptyState icon={Users}>
            <p>
              Seu e-mail ainda não está ligado a nenhuma sociedade. Se você é sócio, peça à diretoria para cadastrar
              este e-mail na sua ficha. Se é da diretoria, peça para ser incluído na tela Diretoria.
            </p>
          </EmptyState>
        )}

        {mandates.data && mandates.data.length > 0 && (
          <section aria-labelledby="board-title" className="grid gap-2">
            <h2 id="board-title" className="mt-0">
              Diretoria
            </h2>
            <ul className="list rounded-box border border-base-300 bg-base-100">
              {mandates.data.map((m) => (
                <li key={`${m.organizationId}-${m.year}`} className="list-row items-center">
                  {m.year === currentYear ? (
                    <Link to="/sociedades/$orgId" params={{ orgId: m.organizationId }} className="font-semibold">
                      {m.organizationName}
                    </Link>
                  ) : (
                    <span className="font-semibold">{m.organizationName}</span>
                  )}
                  <span className="text-sm text-base-content/70">
                    {roleLabels[m.role]} ({m.year})
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {memberships.data && memberships.data.length > 0 && (
          <section aria-labelledby="member-title" className="grid gap-2">
            <h2 id="member-title" className="mt-0">
              Área do sócio
            </h2>
            <ul className="list rounded-box border border-base-300 bg-base-100">
              {memberships.data.map((m) => (
                <li key={m.organizationId} className="list-row items-center">
                  <Link to="/socio/$orgId" params={{ orgId: m.organizationId }} className="font-semibold">
                    {m.organizationName}
                  </Link>
                  <span className="text-sm text-base-content/70">
                    {m.people
                      .map((p) => (p.membershipType ? membershipTypeLabels[p.membershipType] : "não sócio"))
                      .join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
