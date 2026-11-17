import { membershipTypeLabels, type MembershipType } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Upload, Users } from "lucide-react";
import { api, apiError } from "../api";
import { EmptyState } from "../components/EmptyState";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

type Filter = "all" | MembershipType | "former" | "non_member";

const filterLabels: Record<Filter, string> = {
  all: "Todos",
  active: "Sócios ativos",
  cooperating: "Sócios cooperadores",
  former: "Desligados",
  non_member: "Não sócios",
};

const statusLabels: Record<Exclude<Filter, "all">, string> = {
  ...membershipTypeLabels,
  former: "Desligado",
  non_member: "Não sócio",
};

const statusBadge: Record<Exclude<Filter, "all">, string> = {
  active: "badge-success",
  cooperating: "badge-info",
  former: "badge-neutral",
  non_member: "",
};

export const formatDate = (iso: string) => iso.split("-").reverse().join("/");

export function PeoplePage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/pessoas/" });
  const [filter, setFilter] = useState<Filter>("all");

  const people = useQuery({
    queryKey: ["orgs", orgId, "people"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].people.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const statusOf = (p: NonNullable<typeof people.data>[number]): Filter =>
    p.currentMembership ? p.currentMembership.type : p.everMember ? "former" : "non_member";
  const rows = people.data?.filter((p) => filter === "all" || statusOf(p) === filter) ?? [];

  return (
    <main>
      <PageHeader
        title="Pessoas e sócios"
        description="Todas as pessoas da sociedade: sócios ativos, cooperadores, desligados e visitantes. Clique no nome para ver ou corrigir a ficha."
        actions={
          <>
            <Link to="/sociedades/$orgId/pessoas/importar" params={{ orgId }} className="btn">
              <Upload aria-hidden className="size-4" /> Importar planilha
            </Link>
            <Link to="/sociedades/$orgId/pessoas/nova" params={{ orgId }} className="btn btn-primary">
              <Plus aria-hidden className="size-4" /> Nova pessoa
            </Link>
          </>
        }
      />

      <div className="grid gap-4">
        {/* Botões em vez de lista suspensa: as opções ficam à vista. Quebram linha no celular. */}
        <div role="group" aria-labelledby="people-filter-label" className="flex flex-wrap items-center gap-2">
          <span id="people-filter-label" className="text-sm font-semibold">Mostrar</span>
          {(Object.entries(filterLabels) as [Filter, string][]).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? "btn-primary" : "bg-base-100"} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>

        {people.isPending && <Loading />}
        {people.isError && <p role="alert" className="alert alert-error alert-soft">{people.error.message}</p>}
        {people.data?.length === 0 && (
          <EmptyState
            icon={Users}
            action={<Link to="/sociedades/$orgId/pessoas/nova" params={{ orgId }} className="btn btn-primary"><Plus aria-hidden className="size-4" /> Cadastrar pessoa</Link>}
          >
            <p>Nenhuma pessoa cadastrada ainda. Cadastre uma a uma ou importe a planilha de sócios.</p>
          </EmptyState>
        )}
        {!!people.data?.length && (
          <p role="status" className="text-sm text-base-content/70">
            {rows.length === 0 ? (
              <>
                Ninguém nesta situação.{" "}
                <button type="button" data-bare className="link link-primary" onClick={() => setFilter("all")}>Mostrar todas as pessoas</button>
              </>
            ) : (
              `${rows.length} ${rows.length === 1 ? "pessoa" : "pessoas"}`
            )}
          </p>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-box border border-base-300 bg-base-100">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">Situação</th>
                  <th scope="col">Desde</th>
                  <th scope="col">Contato</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const status = statusOf(p) as Exclude<Filter, "all">;
                  return (
                    <tr key={p.id}>
                      <td>
                        <Link to="/sociedades/$orgId/pessoas/$personId" params={{ orgId, personId: p.id }}>{p.fullName}</Link>
                      </td>
                      <td><span className={`badge badge-soft whitespace-nowrap ${statusBadge[status]}`}>{statusLabels[status]}</span></td>
                      <td>{p.currentMembership ? formatDate(p.currentMembership.enrolledAt) : "—"}</td>
                      <td className="text-sm">{[p.phone, p.email].filter(Boolean).join(" · ") || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
