import { membershipTypeLabels, type MembershipType } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { api, apiError } from "../api";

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

export const formatDate = (iso: string) => iso.split("-").reverse().join("/");

export function PeoplePage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/people/" });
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Pessoas e sócios</h1>
        <span className="flex gap-4">
          <Link to="/orgs/$orgId/people/import" params={{ orgId }}>Importar planilha</Link>
          <Link to="/orgs/$orgId/people/new" params={{ orgId }}>Nova pessoa</Link>
        </span>
      </div>

      <label htmlFor="people-filter" className="mr-2">Mostrar</label>
      <select id="people-filter" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
        {Object.entries(filterLabels).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>

      {people.isPending && <p>Carregando…</p>}
      {people.isError && <p role="alert">{people.error.message}</p>}
      {people.data && (
        <p className="mt-2 text-sm text-zinc-600">
          {rows.length} {rows.length === 1 ? "pessoa" : "pessoas"}
        </p>
      )}
      {rows.length > 0 && (
        <table className="mt-2 border-collapse text-left [&_td]:border-b [&_td]:border-zinc-200 [&_td]:px-3 [&_td]:py-2 [&_th]:border-b [&_th]:border-zinc-300 [&_th]:px-3 [&_th]:py-2">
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
              const status = statusOf(p);
              return (
                <tr key={p.id}>
                  <td>
                    <Link to="/orgs/$orgId/people/$personId" params={{ orgId, personId: p.id }}>{p.fullName}</Link>
                  </td>
                  <td>{statusLabels[status as Exclude<Filter, "all">]}</td>
                  <td>{p.currentMembership ? formatDate(p.currentMembership.enrolledAt) : "—"}</td>
                  <td className="text-sm">{[p.phone, p.email].filter(Boolean).join(" · ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
