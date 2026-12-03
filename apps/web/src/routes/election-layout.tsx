import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useParams } from "@tanstack/react-router";
import { ArrowLeft, Copy, MonitorPlay } from "lucide-react";
import { api, apiError } from "../api";
import { useLiveInvalidate } from "../live";
import { useFeedback } from "../components/Feedback";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";

export const electionKey = (orgId: string, electionId?: string) => ["orgs", orgId, "elections", ...(electionId ? [electionId] : [])];

// Os avisos SSE (useLiveInvalidate) atualizam na hora; isto é só a rede de proteção, pausada com uma janela aberta.
export const live = () => (document.querySelector("dialog[open]") ? false : 30_000);

export function useElection(orgId: string, electionId: string, opts: { live?: boolean } = {}) {
  return useQuery({
    queryKey: electionKey(orgId, electionId),
    refetchInterval: opts.live ? live : false,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].elections[":id"].$get({ param: { orgId, id: electionId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
}
export type ElectionState = NonNullable<ReturnType<typeof useElection>["data"]>;
export type ElectionOffice = ElectionState["offices"][number];

/** Toda ação da mesa: chama a API, mostra o aviso e recarrega a eleição. */
export function useElectionAction(orgId: string) {
  const queryClient = useQueryClient();
  const { toast } = useFeedback();
  return useMutation({
    mutationFn: async ({ call }: { call: () => Promise<Response>; ok: string }) => {
      const res = await call();
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: (_, { ok }) => {
      toast(ok);
      return queryClient.invalidateQueries({ queryKey: electionKey(orgId) });
    },
    onError: (e: Error) => toast(e.message, "error"),
  });
}

/** Endereço que os eleitores abrem. Sem WEB_URL na API, usa o endereço pelo qual a mesa entrou. */
export const votingLink = (state: Pick<ElectionState, "votingLink">) => state.votingLink ?? `${window.location.origin}/votar`;
// O código vai no fragmento (#): não chega ao servidor nem aos logs; a tela de votação só preenche o campo.
export const personalVotingLink = (link: string, code: string) => `${link}#codigo=${code}`;
export const isLocalLink =(link: string) => /\/\/(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(link);

const toneClass = { success: "badge-success", neutral: "badge-ghost", warning: "badge-warning" } as const;

// Cabeçalho comum a todas as telas de uma eleição: nome, fase, presentes, link de votação e abas.
export function ElectionLayout() {
  const { orgId, electionId } = useParams({ from: "/authed/sociedades/$orgId/eleicoes/$electionId" });
  const election = useElection(orgId, electionId, { live: true });
  // Um stream só para todas as abas: a chave da eleição também cobre a lista de eleitores e o registro.
  useLiveInvalidate(`/api/orgs/${orgId}/elections/${electionId}/stream`, electionKey(orgId, electionId), 3000);
  const { toast } = useFeedback();

  if (election.isPending) return <Loading />;
  if (election.isError) return <p role="alert" className="alert alert-error alert-soft">{election.error.message}</p>;
  const s = election.data;
  const link = votingLink(s);
  const tabs = [
    { to: "/sociedades/$orgId/eleicoes/$electionId", label: "Painel" },
    { to: "/sociedades/$orgId/eleicoes/$electionId/cadastro", label: "Cadastro" },
    { to: "/sociedades/$orgId/eleicoes/$electionId/relatorio", label: "Relatório" },
    { to: "/sociedades/$orgId/eleicoes/$electionId/registro", label: "Registro" },
  ] as const;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast(isLocalLink(link) ? "Link copiado. Atenção: é um endereço local, só abre na mesma rede." : "Link de votação copiado.");
    } catch {
      toast(`Não foi possível copiar. O link é ${link}`, "info");
    }
  }

  return (
    <main>
      <Link to="/sociedades/$orgId/eleicoes" params={{ orgId }} className="mb-2 inline-flex items-center gap-1 text-sm print:hidden">
        <ArrowLeft aria-hidden className="size-4" /> Todas as eleições
      </Link>
      <div className="print:hidden">
        <PageHeader
          title={s.election.name}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <span className={`badge ${toneClass[s.phase.tone]}`}>{s.phase.label}</span>
              <span className="tabular-nums">{s.quorum.present} de {s.quorum.total} presentes</span>
            </span>
          }
          actions={
            <>
              <button type="button" onClick={copy}><Copy aria-hidden className="size-4" /> Copiar link de votação</button>
              <a className="btn btn-sm min-h-10" href={`/telao/${orgId}/${electionId}`} target="_blank" rel="noreferrer">
                <MonitorPlay aria-hidden className="size-4" /> Abrir telão
              </a>
            </>
          }
        />
        <nav aria-label="Telas da eleição" className="tabs tabs-border mb-6 flex-nowrap overflow-x-auto">
          {tabs.map((t) => (
            <Link key={t.to} to={t.to} params={{ orgId, electionId }} activeOptions={{ exact: true }} className="tab shrink-0" activeProps={{ className: "tab-active", "aria-current": "page" }}>
              {t.label}
            </Link>
          ))}
        </nav>
      </div>
      <Outlet />
    </main>
  );
}
