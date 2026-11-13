import { today } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { api, apiError } from "../api";
import { formatDate } from "./people";

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export const dateRange = (start: string, end: string | null) => (end && end !== start ? `${formatDate(start)} a ${formatDate(end)}` : formatDate(start));

export function ActivitiesPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/activities/" });
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [view, setView] = useState<"list" | "month">("list");
  const [month, setMonth] = useState(new Date().getMonth());
  // Navega mês a mês, passando de ano dentro dos anos que a tela oferece.
  const goMonth = (delta: number) => {
    const m = month + delta;
    setYear(year + Math.floor(m / 12));
    setMonth(((m % 12) + 12) % 12);
  };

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
        <div role="group" aria-label="Forma de ver" className="flex gap-1">
          <button type="button" aria-pressed={view === "list"} className={view === "list" ? "bg-zinc-200 font-semibold" : ""} onClick={() => setView("list")}>Lista</button>
          <button type="button" aria-pressed={view === "month"} className={view === "month" ? "bg-zinc-200 font-semibold" : ""} onClick={() => setView("month")}>Mês</button>
        </div>
        <Link to="/orgs/$orgId/activities/new" params={{ orgId }} className="ml-auto">Nova atividade</Link>
      </div>

      {list.isPending && <p>Carregando…</p>}
      {list.isError && <p role="alert">{list.error.message}</p>}
      {view === "month" && list.data && (
        <section aria-labelledby="month-title" className="mt-4 max-w-5xl">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => goMonth(-1)} disabled={year === currentYear - 1 && month === 0} aria-label="Mês anterior">←</button>
            <h2 id="month-title" className="my-0 min-w-44 text-center">{months[month]} de {year}</h2>
            <button type="button" onClick={() => goMonth(1)} disabled={year === currentYear + 1 && month === 11} aria-label="Próximo mês">→</button>
          </div>
          <MonthGrid orgId={orgId} year={year} month={month} activities={list.data} />
        </section>
      )}

      {view === "list" && list.data?.length === 0 && <p className="mt-4">Nenhuma atividade em {year}. Cadastre o calendário do ano em "Nova atividade".</p>}

      {view === "list" && upcoming.length > 0 && (
        <section aria-labelledby="upcoming-title" className="max-w-3xl">
          <h2 id="upcoming-title">Próximas</h2>
          <ul>{upcoming.map(item)}</ul>
        </section>
      )}

      {view === "list" && done.length > 0 && (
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

type CalendarActivity = { id: string; title: string; startDate: string; endDate: string | null };

/** Grade do mês (semana começando no domingo); atividade de vários dias aparece em cada dia. */
// shortcut: só mostra atividades que começam no ano escolhido; uma que começa em dezembro e termina em janeiro não aparece em janeiro.
function MonthGrid({ orgId, year, month, activities }: { orgId: string; year: number; month: number; activities: CalendarActivity[] }) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array<null>(new Date(year, month, 1).getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const now = today();
  const on = (day: number) => activities.filter((a) => a.startDate <= iso(day) && iso(day) <= (a.endDate ?? a.startDate));

  return (
    <table className="mt-2 w-full table-fixed border-collapse text-sm">
      <thead>
        <tr>
          {weekdays.map((d) => (
            <th key={d} scope="col" className="border-b border-zinc-300 py-1 text-center text-xs font-semibold text-zinc-600">{d}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, w) => (
          <tr key={w}>
            {week.map((day, i) => (
              <td key={i} className={`h-24 border border-zinc-200 p-1 align-top ${day && iso(day) === now ? "bg-amber-50" : ""}`}>
                {day && (
                  <>
                    <span className={`text-xs ${iso(day) === now ? "font-bold" : "text-zinc-500"}`}>
                      {day}
                      {iso(day) === now && <span className="sr-only"> (hoje)</span>}
                    </span>
                    <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-1">
                      {on(day).map((a) => (
                        <li key={a.id}>
                          <Link
                            to="/orgs/$orgId/activities/$activityId"
                            params={{ orgId, activityId: a.id }}
                            title={a.title}
                            className="block truncate rounded bg-zinc-100 px-1 text-xs"
                          >
                            {a.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
