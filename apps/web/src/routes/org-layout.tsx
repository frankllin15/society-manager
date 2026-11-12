import { Link, Outlet, useParams } from "@tanstack/react-router";

const active = { className: "font-bold text-zinc-900 no-underline", "aria-current": "page" as const };

export function OrgLayout() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId" });
  return (
    <div>
      <nav aria-label="Menu da sociedade" className="mb-4 flex flex-wrap gap-4 print:hidden">
        <Link to="/orgs/$orgId" params={{ orgId }} activeOptions={{ exact: true }} activeProps={active}>Painel</Link>
        <Link to="/orgs/$orgId/cash" params={{ orgId }} activeProps={active}>Caixa</Link>
        <Link to="/orgs/$orgId/monthly-fees" params={{ orgId }} activeProps={active}>Contribuições</Link>
        <Link to="/orgs/$orgId/aci" params={{ orgId }} activeProps={active}>ACI</Link>
        <Link to="/orgs/$orgId/grants" params={{ orgId }} activeProps={active}>Verbas</Link>
        <Link to="/orgs/$orgId/activities" params={{ orgId }} activeProps={active}>Atividades</Link>
        <Link to="/orgs/$orgId/people" params={{ orgId }} activeProps={active}>Pessoas</Link>
        <Link to="/orgs/$orgId/report" params={{ orgId }} activeProps={active}>Relatório</Link>
        <Link to="/orgs/$orgId/registrations" params={{ orgId }} activeProps={active}>Fichas</Link>
        <Link to="/orgs/$orgId/board" params={{ orgId }} activeProps={active}>Diretoria</Link>
        <Link to="/orgs/$orgId/year" params={{ orgId }} activeProps={active}>Parâmetros do ano</Link>
        <Link to="/orgs/$orgId/accounts" params={{ orgId }} activeProps={active}>Contas</Link>
        <Link to="/orgs/$orgId/history" params={{ orgId }} activeProps={active}>Histórico</Link>
        <Link to="/">Trocar sociedade</Link>
      </nav>
      <Outlet />
    </div>
  );
}

export function OrgHomePage() {
  return (
    <main>
      <h1>Painel</h1>
      <p>Comece pelos parâmetros do ano e pelas contas. As demais áreas aparecem aqui conforme forem liberadas.</p>
    </main>
  );
}
