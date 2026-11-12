import { today } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { api, apiError } from "../api";
import { formatDate } from "./people";

const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export const dateRange = (start: string, end: string | null) => (end && end !== start ? `${formatDate(start)} a ${formatDate(end)}` : formatDate(start));

export function ActivitiesPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/activities/" });
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);

  const list = useQuery({
    queryKey: ["orgs", orgId, "activities", year],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].activities.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const now = today();
  const upcoming = list.data?.filter((a) => (a.endDate ?? a.startDate) >= now) ?? [];
  const done = list.data?.filter((a) => (a.endDate ?? a.startDate) < now) ?? [];
  const byMonth = Map.groupBy(done, (a) => Number(a.startDate.slice(5, 7)) - 1);

  const item = (a: NonNullable<typeof list.data>[number]) => (
    <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-zinc-200 py-2">
      <span className="w-44 shrink-0 text-sm text-zinc-600">{dateRange(a.startDate, a.endDate)}</span>
      <Link to="/orgs/$orgId/activities/$activityId" params={{ orgId, activityId: a.id }} className="font-semibold">{a.title}</Link>
      {a.location && <span className="text-sm text-zinc-600">{a.location}</span>}
      {a.recurring && <span className="rounded bg-zinc-100 px-2 text-xs">recorrente</span>}
      <span className="ml-auto text-sm">{a.attendeesCount} {a.attendeesCount === 1 ? "pessoa" : "pessoas"}</span>
    </li>
  );

  return (
    <main className="min-w-0">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="mb-0">Atividades</h1>
        <label htmlFor="activities-year" className="mt-0">Ano</label>
        <select id="activities-year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[currentYear + 1, currentYear, currentYear - 1].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <Link to="/orgs/$orgId/activities/new" params={{ orgId }} className="ml-auto">Nova atividade</Link>
      </div>

      {list.isPending && <p>Carregando…</p>}
      {list.isError && <p role="alert">{list.error.message}</p>}
      {list.data?.length === 0 && <p className="mt-4">Nenhuma atividade em {year}. Cadastre o calendário do ano em "Nova atividade".</p>}

      {upcoming.length > 0 && (
        <section aria-labelledby="upcoming-title" className="max-w-3xl">
          <h2 id="upcoming-title">Próximas</h2>
          <ul>{upcoming.map(item)}</ul>
        </section>
      )}

      {done.length > 0 && (
        <section aria-labelledby="done-title" className="max-w-3xl">
          <h2 id="done-title">Realizadas</h2>
          {[...byMonth].map(([month, items]) => (
            <div key={month}>
              <h3 className="mt-4 text-sm font-semibold text-zinc-600">{months[month]}</h3>
              <ul>{items.map(item)}</ul>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
