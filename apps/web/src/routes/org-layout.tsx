import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useParams, useRouterState } from "@tanstack/react-router";
import { api, apiError } from "../api";
import { currentYear, OrgYearProvider, useOrgYear, yearOptions } from "../org-year";

type OrgPath =
  | "/orgs/$orgId"
  | "/orgs/$orgId/cash"
  | "/orgs/$orgId/monthly-fees"
  | "/orgs/$orgId/aci"
  | "/orgs/$orgId/grants"
  | "/orgs/$orgId/people"
  | "/orgs/$orgId/registrations"
  | "/orgs/$orgId/activities"
  | "/orgs/$orgId/report"
  | "/orgs/$orgId/year"
  | "/orgs/$orgId/accounts"
  | "/orgs/$orgId/board"
  | "/orgs/$orgId/history";

// Menu por assunto. Tudo fica à vista: o assunto escolhido mostra suas telas logo abaixo, sem menu escondido.
const groups: { label: string; items: { to: OrgPath; label: string }[] }[] = [
  { label: "Início", items: [{ to: "/orgs/$orgId", label: "Início" }] },
  {
    label: "Dinheiro",
    items: [
      { to: "/orgs/$orgId/cash", label: "Caixa" },
      { to: "/orgs/$orgId/monthly-fees", label: "Contribuições" },
      { to: "/orgs/$orgId/aci", label: "ACI" },
      { to: "/orgs/$orgId/grants", label: "Verbas" },
    ],
  },
  {
    label: "Pessoas",
    items: [
      { to: "/orgs/$orgId/people", label: "Cadastro de pessoas" },
      { to: "/orgs/$orgId/registrations", label: "Fichas recebidas" },
    ],
  },
  { label: "Atividades", items: [{ to: "/orgs/$orgId/activities", label: "Atividades" }] },
  { label: "Relatório anual", items: [{ to: "/orgs/$orgId/report", label: "Relatório anual" }] },
  {
    label: "Configurações",
    items: [
      { to: "/orgs/$orgId/year", label: "Parâmetros do ano" },
      { to: "/orgs/$orgId/accounts", label: "Contas" },
      { to: "/orgs/$orgId/board", label: "Diretoria" },
      { to: "/orgs/$orgId/history", label: "Histórico de alterações" },
    ],
  },
];

export function OrgLayout() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId" });
  return (
    <OrgYearProvider orgId={orgId}>
      <OrgHeader orgId={orgId} />
      <Outlet />
    </OrgYearProvider>
  );
}

function OrgHeader({ orgId }: { orgId: string }) {
  const { year, setYear } = useOrgYear();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const mandates = useQuery({
    queryKey: ["me", "mandates"],
    queryFn: async () => {
      const res = await api.me.mandates.$get();
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const orgName = mandates.data?.find((m) => m.organizationId === orgId)?.organizationName;
  const multipleOrgs = new Set(mandates.data?.map((m) => m.organizationId)).size > 1;

  const rest = pathname.slice(`/orgs/${orgId}`.length).replace(/\/$/, "");
  const isActive = (to: OrgPath) => {
    const suffix = to.slice("/orgs/$orgId".length);
    return suffix === "" ? rest === "" : rest === suffix || rest.startsWith(`${suffix}/`);
  };
  const activeGroup = groups.find((g) => g.items.some((i) => isActive(i.to)));

  return (
    <div className="mb-4 print:hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="m-0 text-lg font-bold">{orgName ?? "Sociedade"}</p>
        {multipleOrgs && <Link to="/" className="text-sm">Trocar de sociedade</Link>}
        <div className="ml-auto flex items-center gap-2">
          <label htmlFor="org-year" className="m-0">Ano</label>
          <select id="org-year" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-describedby="year-hint">
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
                {y === currentYear ? " (atual)" : y === currentYear + 1 ? " (próximo)" : ""}
              </option>
            ))}
          </select>
        </div>
        <span id="year-hint" className="sr-only">Vale para todas as telas</span>
      </div>

      <nav aria-label="Menu da sociedade" className="mt-3">
        {/* O daisyUI só estiliza .tab filho direto de .tabs, por isso sem lista aqui. */}
        <div className="tabs tabs-box flex-wrap bg-base-100">
          {groups.map((g) => {
            const active = g === activeGroup;
            return (
                <Link
                  key={g.label}
                  to={g.items[0]!.to}
                  params={{ orgId }}
                  aria-current={active ? "page" : undefined}
                  className={`tab font-semibold no-underline hover:no-underline ${active ? "tab-active" : "text-base-content"}`}
                >
                  {g.label}
                </Link>
            );
          })}
        </div>
        {activeGroup && activeGroup.items.length > 1 && (
          <ul aria-label={`Telas de ${activeGroup.label}`} className="menu menu-horizontal mt-2 gap-1 rounded-box bg-base-100 p-1">
            {activeGroup.items.map((i) => (
              <li key={i.to}>
                <Link
                  to={i.to}
                  params={{ orgId }}
                  aria-current={isActive(i.to) ? "page" : undefined}
                  className={`no-underline hover:no-underline ${isActive(i.to) ? "menu-active" : "text-base-content"}`}
                >
                  {i.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </nav>

      {year !== currentYear && (
        <div role="note" className="alert alert-warning mt-3">
          <span>Você está vendo <strong>{year}</strong>. Tudo o que fizer agora vale para {year}.</span>
          <button type="button" className="btn-neutral" onClick={() => setYear(currentYear)}>Voltar para {currentYear}</button>
        </div>
      )}
    </div>
  );
}

export function OrgHomePage() {
  return (
    <main>
      <h1>Início</h1>
      <p>Comece pelos parâmetros do ano e pelas contas. As demais áreas aparecem aqui conforme forem liberadas.</p>
    </main>
  );
}
