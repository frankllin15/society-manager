import { createRootRoute, createRoute, redirect } from "@tanstack/react-router";
import { OrgLayout } from "../org/layout";
import { authClient } from "./auth-client";
import { Shell } from "./Shell";

// Rotas-pai: cada assunto pendura as suas telas nelas. Só o router.tsx junta tudo.
export const rootRoute = createRootRoute({ component: Shell });

// Endereços antigos (em inglês), de e-mails já enviados e favoritos: levam ao endereço novo.
const legacySegments: [string, string][] = [
  ["cash/new", "caixa/lancamento-rapido"],
  ["people/new", "pessoas/nova"],
  ["people/import", "pessoas/importar"],
  ["activities/new", "atividades/nova"],
  ["monthly-fees", "contribuicoes"],
  ["cash", "caixa"],
  ["grants", "verbas"],
  ["people", "pessoas"],
  ["registrations", "fichas"],
  ["activities", "atividades"],
  ["report", "relatorio"],
  ["year", "parametros"],
  ["accounts", "contas"],
  ["board", "diretoria"],
  ["history", "historico"],
];
export function legacyHref(splat: string, search: string) {
  const [orgId = "", ...rest] = splat.split("/");
  let path = rest.join("/");
  const hit = legacySegments.find(([old]) => path === old || path.startsWith(`${old}/`));
  if (hit) path = hit[1] + path.slice(hit[0].length);
  const query = search
    .replace(/([?&])month=/, "$1mes=")
    .replace(/([?&])activityId=/, "$1atividade=")
    .replace(/([?&])payFor=/, "$1pagar=");
  return `/sociedades/${orgId}${path ? `/${path}` : ""}${query}`;
}
const legacyLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  beforeLoad: () => {
    throw redirect({ to: "/entrar" });
  },
});
const legacyMemberRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/member/$orgId",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/socio/$orgId", params: { orgId: params.orgId } });
  },
});
const legacyOrgRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/orgs/$",
  beforeLoad: ({ params, location }) => {
    throw redirect({ href: legacyHref(params._splat ?? "", location.searchStr) });
  },
});
// Links de convite do antigo script de criação: o cadastro agora é aberto, sem token.
const legacyOrgSetupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/criar-sociedade/$token",
  beforeLoad: () => {
    throw redirect({ to: "/criar-sociedade" });
  },
});
export const legacyRoutes = [legacyLoginRoute, legacyMemberRoute, legacyOrgRoute, legacyOrgSetupRoute];

// Rotas filhas desta exigem sessão; sem sessão, vai para o login. Com senha provisória, primeiro cria a senha.
export const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authed",
  beforeLoad: async () => {
    const { data } = await authClient.getSession();
    if (!data) throw redirect({ to: "/entrar" });
    if (data.user.mustChangePassword) throw redirect({ to: "/senha" });
  },
});

export const orgRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/sociedades/$orgId",
  component: OrgLayout,
});
