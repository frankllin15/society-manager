import { Link, Outlet, useParams, useRouterState } from "@tanstack/react-router";
import { CalendarDays, FileText, House, Settings, Users, Wallet, type LucideIcon } from "lucide-react";
import { currentYear, useOrgYear } from "../org-year";
import { pageClass } from "../components/PageHeader";

export type OrgPath =
  | "/sociedades/$orgId"
  | "/sociedades/$orgId/caixa"
  | "/sociedades/$orgId/contribuicoes"
  | "/sociedades/$orgId/aci"
  | "/sociedades/$orgId/verbas"
  | "/sociedades/$orgId/pessoas"
  | "/sociedades/$orgId/fichas"
  | "/sociedades/$orgId/atividades"
  | "/sociedades/$orgId/relatorio"
  | "/sociedades/$orgId/parametros"
  | "/sociedades/$orgId/contas"
  | "/sociedades/$orgId/diretoria"
  | "/sociedades/$orgId/historico";

// Menu por assunto. Tudo fica à vista: o assunto escolhido mostra suas telas logo abaixo, sem menu escondido.
const groups: { label: string; icon: LucideIcon; items: { to: OrgPath; label: string }[] }[] = [
  { label: "Início", icon: House, items: [{ to: "/sociedades/$orgId", label: "Início" }] },
  {
    label: "Dinheiro",
    icon: Wallet,
    items: [
      { to: "/sociedades/$orgId/caixa", label: "Caixa" },
      { to: "/sociedades/$orgId/contribuicoes", label: "Contribuições" },
      { to: "/sociedades/$orgId/aci", label: "ACI" },
      { to: "/sociedades/$orgId/verbas", label: "Verbas" },
    ],
  },
  {
    label: "Pessoas",
    icon: Users,
    items: [
      { to: "/sociedades/$orgId/pessoas", label: "Cadastro de pessoas" },
      { to: "/sociedades/$orgId/fichas", label: "Fichas recebidas" },
    ],
  },
  { label: "Atividades", icon: CalendarDays, items: [{ to: "/sociedades/$orgId/atividades", label: "Atividades" }] },
  { label: "Relatório anual", icon: FileText, items: [{ to: "/sociedades/$orgId/relatorio", label: "Relatório anual" }] },
  {
    label: "Configurações",
    icon: Settings,
    items: [
      { to: "/sociedades/$orgId/parametros", label: "Parâmetros do ano" },
      { to: "/sociedades/$orgId/contas", label: "Contas" },
      { to: "/sociedades/$orgId/diretoria", label: "Diretoria" },
      { to: "/sociedades/$orgId/historico", label: "Histórico de alterações" },
    ],
  },
];

export function OrgLayout() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId" });
  return (
    <>
      <OrgMenu orgId={orgId} />
      <div className={pageClass}>
        <Outlet />
      </div>
    </>
  );
}

function OrgMenu({ orgId }: { orgId: string }) {
  const { year, setYear } = useOrgYear();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const rest = pathname.slice(`/sociedades/${orgId}`.length).replace(/\/$/, "");
  const isActive = (to: OrgPath) => {
    const suffix = to.slice("/sociedades/$orgId".length);
    return suffix === "" ? rest === "" : rest === suffix || rest.startsWith(`${suffix}/`);
  };
  const activeGroup = groups.find((g) => g.items.some((i) => isActive(i.to)));

  return (
    <div className="border-b border-base-300 bg-base-100 print:hidden">
      <nav aria-label="Menu da sociedade" className="mx-auto grid max-w-screen-2xl gap-2 px-4 py-2 lg:px-6">
        {/* O daisyUI só estiliza .tab filho direto de .tabs, por isso sem lista aqui. No celular as abas rolam em vez de quebrar linha. */}
        <div className="tabs tabs-box flex-nowrap overflow-x-auto">
          {groups.map((g) => {
            const active = g === activeGroup;
            return (
              <Link
                key={g.label}
                to={g.items[0]!.to}
                params={{ orgId }}
                // exact: sem isso o Link marca aria-current em toda rota "pai" (o Início ficava ativo em todas as telas, e o daisyUI pinta a aba).
                activeOptions={{ exact: true }}
                aria-current={active ? "page" : undefined}
                className={`tab shrink-0 gap-2 font-semibold whitespace-nowrap ${active ? "tab-active" : "text-base-content"}`}
              >
                <g.icon aria-hidden className="size-4" />
                {g.label}
              </Link>
            );
          })}
        </div>
        {activeGroup && activeGroup.items.length > 1 && (
          <ul aria-label={`Telas de ${activeGroup.label}`} className="menu menu-horizontal flex-wrap gap-1 p-0">
            {activeGroup.items.map((i) => (
              <li key={i.to}>
                <Link to={i.to} params={{ orgId }} aria-current={isActive(i.to) ? "page" : undefined} className={isActive(i.to) ? "menu-active" : "text-base-content"}>
                  {i.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {year !== currentYear && (
          <div role="note" className="alert alert-warning">
            <span>Você está vendo <strong>{year}</strong>. Tudo o que fizer agora vale para {year}.</span>
            <button type="button" className="btn-neutral" onClick={() => setYear(currentYear)}>Voltar para {currentYear}</button>
          </div>
        )}
      </nav>
    </div>
  );
}
