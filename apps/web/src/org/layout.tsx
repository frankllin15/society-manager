import { Link, Outlet, type RegisteredRouter, useParams, useRouterState } from "@tanstack/react-router";
import { CalendarDays, FileText, House, type LucideIcon, Settings, Users, Wallet } from "lucide-react";
import { currentYear, useOrgYear } from "../app/org-year";
import { pageClass } from "../components/PageHeader";

// Telas da Sociedade que só pedem orgId, tiradas do router: o menu só aceita tela que existe.
type AppPath = keyof RegisteredRouter["routesByPath"] & string;
export type OrgPath = Exclude<
  Extract<AppPath, `/sociedades/$orgId${string}`>,
  `/sociedades/$orgId/${string}$${string}` | `${string}/`
>;

// Menu por assunto. Tudo fica à vista: o assunto escolhido mostra suas telas logo abaixo, sem menu escondido.
const groups: { label: string; short?: string; icon: LucideIcon; items: { to: OrgPath; label: string }[] }[] = [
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
      { to: "/sociedades/$orgId/eleicoes", label: "Eleições" },
    ],
  },
  { label: "Atividades", icon: CalendarDays, items: [{ to: "/sociedades/$orgId/atividades", label: "Atividades" }] },
  {
    label: "Relatório anual",
    short: "Relatório",
    icon: FileText,
    items: [{ to: "/sociedades/$orgId/relatorio", label: "Relatório anual" }],
  },
  {
    label: "Configurações",
    short: "Ajustes",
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
      {/* No celular o menu de assuntos fica embaixo: sobra espaço para ele não cobrir o fim da tela. */}
      <div className={`${pageClass} max-md:pb-24`}>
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
  const subItems = activeGroup && activeGroup.items.length > 1 ? activeGroup.items : null;

  return (
    <>
      {/* No celular os assuntos vão para o menu inferior; sem telas nem aviso, a faixa de cima ficaria vazia. */}
      <div
        className={`border-b border-base-300 bg-base-100 print:hidden ${subItems || year !== currentYear ? "" : "max-md:hidden"}`}
      >
        <nav aria-label="Menu da sociedade" className="mx-auto grid max-w-screen-2xl gap-2 px-4 py-2 lg:px-6">
          {/* O daisyUI só estiliza .tab filho direto de .tabs, por isso sem lista aqui. No celular as abas dão lugar ao menu inferior. */}
          <div className="tabs tabs-box hidden flex-nowrap overflow-x-auto md:flex">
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
          {activeGroup && subItems && (
            <ul
              aria-label={`Telas de ${activeGroup.label}`}
              className="menu menu-horizontal flex-nowrap gap-1 overflow-x-auto p-0 md:flex-wrap"
            >
              {subItems.map((i) => (
                <li key={i.to}>
                  <Link
                    to={i.to}
                    params={{ orgId }}
                    aria-current={isActive(i.to) ? "page" : undefined}
                    className={isActive(i.to) ? "menu-active" : "text-base-content"}
                  >
                    {i.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {year !== currentYear && (
            <div role="note" className="alert alert-warning">
              <span>
                Você está vendo <strong>{year}</strong>. Tudo o que fizer agora vale para {year}.
              </span>
              <button type="button" className="btn-neutral" onClick={() => setYear(currentYear)}>
                Voltar para {currentYear}
              </button>
            </div>
          )}
        </nav>
      </div>
      {/* Menu inferior do celular: os mesmos assuntos, ao alcance do polegar. */}
      <nav aria-label="Assuntos" className="dock z-40 border-base-300 md:hidden print:hidden">
        {groups.map((g) => (
          <Link
            key={g.label}
            to={g.items[0]!.to}
            params={{ orgId }}
            activeOptions={{ exact: true }}
            aria-current={g === activeGroup ? "page" : undefined}
            className={g === activeGroup ? "text-primary" : "text-base-content/70"}
          >
            <g.icon aria-hidden className="size-5" />
            <span className="dock-label">{g.short ?? g.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
