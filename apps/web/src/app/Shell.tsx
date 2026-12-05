import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useMatch, useMatches } from "@tanstack/react-router";
import { Building2, ChevronDown, CircleUser, KeyRound, LogOut } from "lucide-react";
import type { CSSProperties } from "react";
import { FeedbackProvider } from "../components/Feedback";
import { pageClass } from "../components/PageHeader";
import { api, ok } from "./api";
import { authClient, shownLogin } from "./auth-client";
import { currentYear, OrgYearProvider, useOrgYear, yearOptions } from "./org-year";

// Moldura de todas as telas: a faixa do topo com a sociedade, o ano e o menu da conta.
export function Shell() {
  // Dentro de uma sociedade, a mesma faixa do topo mostra a sociedade e o ano, que valem para todas as telas dela.
  const orgId = useMatch({ from: "/authed/sociedades/$orgId", shouldThrow: false })?.params.orgId;
  // Votação no celular e telão: tela cheia, sem a faixa do topo.
  const bare = useMatches({ select: (ms) => ms.some((m) => m.staticData.bare) });
  if (bare)
    return (
      <FeedbackProvider>
        <Outlet />
      </FeedbackProvider>
    );
  const page = (
    <>
      <AppBar orgId={orgId} />
      {orgId ? (
        <Outlet />
      ) : (
        <div className={pageClass}>
          <Outlet />
        </div>
      )}
    </>
  );
  return (
    <FeedbackProvider>
      {orgId ? (
        <OrgYearProvider key={orgId} orgId={orgId}>
          {page}
        </OrgYearProvider>
      ) : (
        page
      )}
    </FeedbackProvider>
  );
}

function AppBar({ orgId }: { orgId?: string }) {
  const session = authClient.useSession();
  const { year, setYear } = useOrgYear();
  const mandates = useQuery({
    queryKey: ["me", "mandates"],
    enabled: !!orgId,
    queryFn: async () => {
      return ok(api.me.mandates.$get());
    },
  });
  const orgName = mandates.data?.find((m) => m.organizationId === orgId)?.organizationName;
  const multipleOrgs = new Set(mandates.data?.map((m) => m.organizationId)).size > 1;

  // Uma linha só, também no celular: sociedade, ano e o menu da conta (senha, trocar de sociedade, sair).
  return (
    <header className="navbar min-h-0 gap-3 border-b border-base-300 bg-base-100 px-4 py-2 lg:px-6 print:hidden">
      <div className="flex min-w-0 flex-1 items-baseline gap-x-2">
        {/* Dentro de uma sociedade, no celular, só o nome dela: o do app não cabe junto. */}
        <Link
          to="/"
          className={`shrink-0 font-bold text-base-content ${orgId ? "hidden text-sm md:inline" : "text-lg"}`}
        >
          Gestão da Sociedade
        </Link>
        {orgId && (
          <>
            <span aria-hidden="true" className="hidden text-base-content/50 md:inline">
              ·
            </span>
            <span className="truncate text-lg font-bold" title={orgName}>
              {orgName ?? "Sociedade"}
            </span>
          </>
        )}
      </div>
      {orgId && (
        <div className="flex shrink-0 items-center gap-2">
          <label htmlFor="org-year" className="m-0 hidden sm:inline">
            Ano
          </label>
          <select
            id="org-year"
            className="w-auto"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="Ano"
            aria-describedby="year-hint"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
                {y === currentYear ? " (atual)" : y === currentYear + 1 ? " (próximo)" : ""}
              </option>
            ))}
          </select>
          <span id="year-hint" className="sr-only">
            Vale para todas as telas
          </span>
        </div>
      )}
      {session.data && (
        <AccountMenu
          login={shownLogin(session.data.user)}
          canChangePassword={!session.data.user.mustChangePassword}
          multipleOrgs={multipleOrgs}
        />
      )}
    </header>
  );
}

/** Menu da conta: o login de quem entrou e as ações que não são do dia a dia. Fecha com Esc ou clique fora (popover). */
function AccountMenu({
  login,
  canChangePassword,
  multipleOrgs,
}: {
  login: string;
  canChangePassword: boolean;
  multipleOrgs: boolean;
}) {
  const close = (e: { currentTarget: HTMLElement }) =>
    (e.currentTarget.closest("[popover]") as HTMLElement | null)?.hidePopover();
  return (
    <>
      <button
        type="button"
        popoverTarget="account-menu"
        aria-label={`Conta${login ? ` de ${login}` : ""}: trocar senha e sair`}
        className="btn-ghost shrink-0 gap-1 px-2 font-normal"
        style={{ anchorName: "--account-menu" } as CSSProperties}
      >
        <CircleUser aria-hidden className="size-5" />
        <span className="hidden max-w-40 truncate md:inline">{login || "Conta"}</span>
        <ChevronDown aria-hidden className="size-4" />
      </button>
      <ul
        popover="auto"
        id="account-menu"
        className="dropdown dropdown-end menu w-60 rounded-box border border-base-300 bg-base-100 p-2 text-base-content shadow"
        style={{ positionAnchor: "--account-menu" } as CSSProperties}
      >
        {login && <li className="menu-title truncate">{login}</li>}
        {multipleOrgs && (
          <li>
            <Link to="/" onClick={close}>
              <Building2 aria-hidden className="size-4" /> Trocar de sociedade
            </Link>
          </li>
        )}
        {canChangePassword && (
          <li>
            <Link to="/senha" onClick={close}>
              <KeyRound aria-hidden className="size-4" /> Trocar senha
            </Link>
          </li>
        )}
        <li>
          <button
            type="button"
            data-bare
            onClick={() => authClient.signOut().then(() => window.location.assign("/entrar"))}
          >
            <LogOut aria-hidden className="size-4" /> Sair
          </button>
        </li>
      </ul>
    </>
  );
}
