import { dateRange, formatDate, lastDay, monthNames, nextOccurrence, occursOn, today } from "@sm/shared";
import { Link, useParams } from "@tanstack/react-router";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { useOrgYear, yearOptions } from "../app/org-year";
import { useActivities } from "../app/queries";
import { EmptyState } from "../components/EmptyState";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const weekdayNames = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Quando a atividade acontece: o período ou, na recorrente, o dia da semana e o próximo encontro. */
export function whenText(
  a: { startDate: string; endDate: string | null; recurring: boolean; startTime: string | null },
  now = today(),
) {
  const time = a.startTime ? `, ${a.startTime.replace(":", "h")}` : "";
  if (!a.recurring) return `${dateRange(a.startDate, a.endDate)}${time}`;
  const next = nextOccurrence(a, now);
  const day = new Date(`${a.startDate}T00:00:00Z`).getUTCDay();
  // Sábado e domingo são masculinos: "todo sábado", "toda segunda".
  return `${day === 0 || day === 6 ? "Todo" : "Toda"} ${weekdayNames[day]}${time}${next ? ` · próximo ${formatDate(next)}` : ` · até ${formatDate(lastDay(a))}`}`;
}
export function ActivitiesPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/atividades/" });
  const { year, setYear } = useOrgYear();
  const [view, setView] = useState<"list" | "month">("list");
  const [month, setMonth] = useState(Number(today().slice(5, 7)) - 1);
  // Navega mês a mês, passando de ano dentro dos anos que a tela oferece.
  const goMonth = (delta: number) => {
    const m = month + delta;
    setYear(year + Math.floor(m / 12));
    setMonth(((m % 12) + 12) % 12);
  };

  const list = useActivities(orgId, year);

  const now = today();
  const upcoming = list.data?.filter((a) => lastDay(a) >= now) ?? [];
  const done = list.data?.filter((a) => lastDay(a) < now) ?? [];
  const byMonth = Map.groupBy(done, (a) => Number(a.startDate.slice(5, 7)) - 1);

  const item = (a: NonNullable<typeof list.data>[number]) => (
    <li
      key={a.id}
      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-base-300 px-4 py-3 last:border-b-0"
    >
      <span className="w-44 shrink-0 text-sm text-base-content/70">{whenText(a, now)}</span>
      <Link
        to="/sociedades/$orgId/atividades/$activityId"
        params={{ orgId, activityId: a.id }}
        className="font-semibold"
      >
        {a.title}
      </Link>
      {a.location && <span className="text-sm text-base-content/70">{a.location}</span>}
      {a.recurring && <span className="badge badge-soft badge-sm">recorrente</span>}
      <span className="ml-auto text-sm">
        {a.recurring && a.meetings
          ? `média de ${a.meetings.average} em ${a.meetings.count} ${a.meetings.count === 1 ? "encontro" : "encontros"}`
          : `${a.attendeesCount} ${a.attendeesCount === 1 ? "pessoa" : "pessoas"}`}
      </span>
    </li>
  );

  return (
    <main>
      <PageHeader
        title="Atividades"
        description="O calendário da sociedade: o que está marcado e o que já aconteceu, com quem participou."
        actions={
          <Link to="/sociedades/$orgId/atividades/nova" params={{ orgId }} className="btn btn-primary">
            <Plus aria-hidden className="size-4" /> Nova atividade
          </Link>
        }
      />

      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span id="view-label" className="text-sm font-semibold">
            Ver como
          </span>
          {/* biome-ignore lint/a11y/useSemanticElements: grupo de botões de alternância; fieldset mudaria o layout. */}
          <div role="group" aria-labelledby="view-label" className="join">
            <button
              type="button"
              aria-pressed={view === "list"}
              className={`join-item ${view === "list" ? "btn-neutral" : "bg-base-100"}`}
              onClick={() => setView("list")}
            >
              Lista
            </button>
            <button
              type="button"
              aria-pressed={view === "month"}
              className={`join-item ${view === "month" ? "btn-neutral" : "bg-base-100"}`}
              onClick={() => setView("month")}
            >
              Mês
            </button>
          </div>
        </div>

        {list.isPending && <Loading />}
        {list.isError && (
          <p role="alert" className="alert alert-error alert-soft">
            {list.error.message}
          </p>
        )}
        {view === "month" && list.data && (
          <section aria-labelledby="month-title" className="card card-border bg-base-100">
            <div className="card-body gap-2 p-2 sm:p-4">
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  className="btn-ghost btn-square"
                  onClick={() => goMonth(-1)}
                  disabled={year === yearOptions.at(-1) && month === 0}
                  aria-label="Mês anterior"
                >
                  <ChevronLeft aria-hidden className="size-5" />
                </button>
                <h2 id="month-title" className="my-0 min-w-44 text-center">
                  {monthNames[month]} de {year}
                </h2>
                <button
                  type="button"
                  className="btn-ghost btn-square"
                  onClick={() => goMonth(1)}
                  disabled={year === yearOptions[0] && month === 11}
                  aria-label="Próximo mês"
                >
                  <ChevronRight aria-hidden className="size-5" />
                </button>
              </div>
              <MonthGrid orgId={orgId} year={year} month={month} activities={list.data} />
            </div>
          </section>
        )}

        {view === "list" && list.data?.length === 0 && (
          <EmptyState
            icon={CalendarDays}
            action={
              <Link to="/sociedades/$orgId/atividades/nova" params={{ orgId }} className="btn btn-primary">
                <Plus aria-hidden className="size-4" /> Cadastrar atividade
              </Link>
            }
          >
            <p>Nenhuma atividade em {year}. Cadastre o calendário do ano.</p>
          </EmptyState>
        )}

        {view === "list" && upcoming.length > 0 && (
          <section aria-labelledby="upcoming-title" className="grid gap-2">
            <h2 id="upcoming-title" className="mt-0">
              Próximas
            </h2>
            <ul className="rounded-box border border-base-300 bg-base-100">{upcoming.map(item)}</ul>
          </section>
        )}

        {view === "list" && done.length > 0 && (
          <section aria-labelledby="done-title" className="grid gap-2">
            <h2 id="done-title" className="mt-0">
              Realizadas
            </h2>
            {[...byMonth].map(([month, items]) => (
              <div key={month} className="grid gap-1">
                <h3 className="text-sm font-semibold text-base-content/70">{monthNames[month]}</h3>
                <ul className="rounded-box border border-base-300 bg-base-100">{items.map(item)}</ul>
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}

type CalendarActivity = { id: string; title: string; startDate: string; endDate: string | null; recurring: boolean };

/** Grade do mês (semana começando no domingo); atividade de vários dias aparece em cada dia, e a recorrente, em cada encontro. */
// shortcut: só mostra atividades que começam no ano escolhido; uma que começa em dezembro e termina em janeiro não aparece em janeiro.
function MonthGrid({
  orgId,
  year,
  month,
  activities,
}: {
  orgId: string;
  year: number;
  month: number;
  activities: CalendarActivity[];
}) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array<null>(new Date(year, month, 1).getDay()).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const now = today();
  const on = (day: number) => activities.filter((a) => occursOn(a, iso(day)));

  return (
    <table className="mt-2 w-full table-fixed border-collapse text-sm">
      <thead>
        <tr>
          {weekdays.map((d) => (
            <th
              key={d}
              scope="col"
              className="border-b border-base-300 py-1 text-center text-xs font-semibold text-base-content/70"
            >
              {d}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, w) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a posição na grade do calendário é a identidade da célula.
          <tr key={w}>
            {week.map((day, i) => (
              <td
                // biome-ignore lint/suspicious/noArrayIndexKey: a posição na grade do calendário é a identidade da célula.
                key={i}
                className={`h-24 border border-base-300 p-1 align-top ${day && iso(day) === now ? "bg-warning/15" : ""}`}
              >
                {day && (
                  <>
                    <span className={`text-xs ${iso(day) === now ? "font-bold" : "text-base-content/70"}`}>
                      {day}
                      {iso(day) === now && <span className="sr-only"> (hoje)</span>}
                    </span>
                    <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-1">
                      {on(day).map((a) => (
                        <li key={a.id}>
                          <Link
                            to="/sociedades/$orgId/atividades/$activityId"
                            params={{ orgId, activityId: a.id }}
                            title={a.title}
                            className="block truncate rounded bg-base-200 px-1 text-xs"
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
