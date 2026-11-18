import { absoluteMajority, boardDecides, electionRuleLabels, pct, plural } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "../components/Feedback";
import { Loading } from "../components/Loading";
import { electionKey, useElection, useElectionAction, type ElectionOffice, type ElectionState } from "./election-layout";

const stateLabel = { done: "Concluído", running: "Em andamento", waiting: "Aguardando a mesa", not_started: "Não iniciado" } as const;
const stateClass = { done: "badge-success", running: "badge-warning", waiting: "badge-info badge-soft", not_started: "badge-ghost" } as const;

export function ElectionPanelPage() {
  const { orgId, electionId } = useParams({ from: "/authed/sociedades/$orgId/eleicoes/$electionId/" });
  const election = useElection(orgId, electionId, { live: true });
  if (election.isPending) return <Loading />;
  if (election.isError) return <p role="alert" className="alert alert-error alert-soft">{election.error.message}</p>;
  const s = election.data;
  return (
    <div className="grid gap-6">
      <NowBanner s={s} orgId={orgId} />
      {s.offices.map((o) => <OfficeCard key={o.id} s={s} office={o} orgId={orgId} />)}
      {s.offices.some((o) => o.elected && o.mandateRole) && <BoardLaunch s={s} orgId={orgId} />}
    </div>
  );
}

const boardStatus = {
  ok: "pronto para lançar",
  no_person: "sem cadastro de pessoa",
  no_access: "sem acesso: gere na ficha da pessoa",
  already_in_board: "já está na diretoria deste ano",
  role_taken: "cargo já ocupado neste ano",
} as const;

// Depois de eleger, lança os eleitos como mandatos da Diretoria (só quem tem acesso e cujo cargo está livre).
function BoardLaunch({ s, orgId }: { s: ElectionState; orgId: string }) {
  const [year, setYear] = useState(Number(s.election.referenceDate.slice(0, 4)) + 1);
  const act = useElectionAction(orgId);
  const param = { orgId, id: s.election.id };
  const now = new Date().getFullYear();
  const preview = useQuery({
    queryKey: [...electionKey(orgId, s.election.id), "board", year],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].elections[":id"].board.$get({ param, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const ready = preview.data?.filter((r) => r.status === "ok").length ?? 0;
  return (
    <section aria-labelledby="board-launch" className="card card-border bg-base-100">
      <div className="card-body gap-3">
        <h2 id="board-launch" className="m-0">Lançar na Diretoria</h2>
        <label className="flex items-center gap-2">
          Diretoria de
          <select className="w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[now, now + 1].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        {preview.data && (
          <ul className="grid gap-1">
            {preview.data.map((r) => (
              <li key={r.officeId} className="flex flex-wrap items-center gap-2">
                <strong>{r.office}:</strong> {r.name}
                <span className={`badge badge-sm ${r.status === "ok" ? "badge-success" : "badge-warning badge-soft"}`}>{boardStatus[r.status]}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="card-actions">
          <button type="button" className="btn-primary" disabled={!ready || act.isPending} onClick={() => act.mutate({ ok: `${plural(ready, "mandato incluído", "mandatos incluídos")} na Diretoria de ${year}`, call: () => api.orgs[":orgId"].elections[":id"].board.$post({ param, json: { year } }) })}>
            Lançar {plural(ready, "eleito", "eleitos")}
          </button>
        </div>
      </div>
    </section>
  );
}

// Faixa "Agora": a etapa aberta, quantos já enviaram e quem falta, ou o próximo passo.
function NowBanner({ s, orgId }: { s: ElectionState; orgId: string }) {
  const act = useElectionAction(orgId);
  const { confirm } = useFeedback();
  const param = { orgId, id: s.election.id };
  const stage = s.stage;

  if (!stage) {
    const next = s.offices.find((o) => o.state !== "done");
    const text = !s.offices.length
      ? "Cadastre os cargos na aba Cadastro."
      : !next
        ? "Todos os cargos estão preenchidos. Confira o Relatório."
        : s.quorum.present === 0
          ? "Ninguém credenciado ainda. Entregue os códigos: ao entrar com o código, a pessoa fica presente."
          : `Próximo passo: ${next.name} — ${nextStep(next)}.`;
    return (
      <section aria-label="Agora" className="alert alert-info alert-soft">
        <span>{text}</span>
      </section>
    );
  }

  const verb = stage.kind === "round" ? "votaram" : "indicaram";
  const title = stage.kind === "round" ? `${stage.officeName} · ${stage.number}º escrutínio aberto` : `${stage.officeName} · indicações abertas`;
  async function close() {
    if (!stage) return;
    const missing = stage.missing.length;
    const message = missing
      ? `Ainda faltam ${plural(missing, "presente", "presentes")}: ${stage.missing.join(", ")}. Quem não enviou até agora fica de fora desta etapa. Encerrar mesmo assim?`
      : "Todos os presentes já enviaram. Encerrar agora?";
    if (!(await confirm({ title: stage.kind === "round" ? "Fechar e apurar" : "Encerrar indicações", message, confirmLabel: "Encerrar" }))) return;
    if (stage.kind === "round") act.mutate({ ok: "Escrutínio apurado", call: () => api.orgs[":orgId"].elections[":id"].rounds[":roundId"].close.$post({ param: { ...param, roundId: stage.roundId } }) });
    else act.mutate({ ok: "Indicações encerradas", call: () => api.orgs[":orgId"].elections[":id"].offices[":officeId"].nominations.close.$post({ param: { ...param, officeId: stage.officeId } }) });
  }

  return (
    <section aria-label="Agora" className="card border-2 border-warning bg-base-100">
      <div className="card-body gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0">{title}</h2>
          <span className="badge badge-warning">● ao vivo</span>
        </div>
        <p className="text-3xl font-bold tabular-nums">
          {stage.done} <span className="text-lg font-normal text-base-content/70">de {s.quorum.present} já {verb}</span>
        </p>
        <progress className="progress progress-warning w-full" value={stage.done} max={Math.max(s.quorum.present, 1)} />
        {stage.missing.length > 0 && (
          <details>
            <summary className="cursor-pointer">Faltam {stage.missing.length}</summary>
            <p className="mt-2 text-sm">{stage.missing.join(", ")}</p>
          </details>
        )}
        <div className="card-actions">
          <button type="button" className="btn-warning" onClick={close} disabled={act.isPending}>
            {stage.kind === "round" ? "Fechar e apurar" : "Encerrar indicações"}
          </button>
        </div>
      </div>
    </section>
  );
}

function nextStep(o: ElectionOffice) {
  const last = o.rounds.at(-1);
  if (o.maxNominations > 0 && !o.nominationStatus) return "abrir as indicações";
  if (o.nominationStatus === "closed" && !o.rounds.length) return "registrar os aceites e abrir o 1º escrutínio";
  if (!last) return "abrir o 1º escrutínio";
  if (last.result?.elected || boardDecides(last.result ?? { elected: null }, o.rule, last.number)) return "confirmar o eleito";
  return `abrir o ${last.number + 1}º escrutínio`;
}

function OfficeCard({ s, office: o, orgId }: { s: ElectionState; office: ElectionOffice; orgId: string }) {
  const act = useElectionAction(orgId);
  const { confirm } = useFeedback();
  const [include, setInclude] = useState("");
  const param = { orgId, id: s.election.id, officeId: o.id };
  const offices = api.orgs[":orgId"].elections[":id"].offices[":officeId"];
  const busy = !!s.stage;
  const last = o.rounds.at(-1);
  const roundOpen = last?.open ?? false;
  const canNominate = !o.elected && o.maxNominations > 0 && !o.nominationStatus && !busy;
  const canRound = !o.elected && !busy && (o.rounds.length || 0) < 3 && (o.maxNominations === 0 || o.nominationStatus === "closed") && !(last && !last.open && last.result?.elected);
  const notCandidates = s.eligible.filter((v) => !o.candidacies.some((k) => k.voterId === v.id && k.status === "accepted"));
  const steps = [...(o.maxNominations > 0 ? ["Indicação"] : []), "1º escrutínio", "2º escrutínio", "3º escrutínio", "Eleito"];
  const reached = (o.maxNominations > 0 && o.nominationStatus ? 1 : 0) + o.rounds.length + (o.elected ? 1 : 0);

  function setStatus(voterId: string, current: string, status: "accepted" | "declined", name: string) {
    // 2º clique no mesmo botão volta para "sem resposta".
    const next = current === status ? "pending" : status;
    act.mutate({ ok: `${name}: ${next === "accepted" ? "aceitou" : next === "declined" ? "declinou" : "sem resposta"}`, call: () => offices.candidacies[":voterId"].$put({ param: { ...param, voterId }, json: { status: next } }) });
  }

  return (
    <section aria-labelledby={`office-${o.id}`} className="card card-border bg-base-100">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`office-${o.id}`} className="m-0">{o.name}</h2>
          <span className="flex items-center gap-2 text-sm">
            <span className="text-base-content/70">{electionRuleLabels[o.rule]}</span>
            <span className={`badge ${stateClass[o.state]}`}>{stateLabel[o.state]}</span>
          </span>
        </div>
        <ul className="steps steps-horizontal w-full overflow-x-auto text-xs" aria-label="Etapas do cargo">
          {steps.map((st, i) => <li key={st} className={`step ${i < reached ? "step-primary" : ""}`}>{st}</li>)}
        </ul>

        {o.elected && (
          <p className="flex items-center gap-2 text-lg font-semibold text-success">
            <CheckCircle2 aria-hidden className="size-6" /> Eleito(a): {o.elected.name}
          </p>
        )}

        {o.candidacies.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <caption className="text-left font-semibold">Indicados e aceites</caption>
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">Indicações</th>
                  <th scope="col">Resposta</th>
                </tr>
              </thead>
              <tbody>
                {o.candidacies.map((k) => (
                  <tr key={k.voterId}>
                    <td>{k.name}</td>
                    <td className="tabular-nums">{k.nominations || "incluído pela mesa"}</td>
                    <td className="flex flex-wrap gap-1">
                      {!o.elected && !roundOpen ? (
                        <>
                          <button type="button" className={k.status === "accepted" ? "btn-success" : "btn-outline"} aria-pressed={k.status === "accepted"} onClick={() => setStatus(k.voterId, k.status, "accepted", k.name)}>Aceitou</button>
                          <button type="button" className={k.status === "declined" ? "btn-error" : "btn-outline"} aria-pressed={k.status === "declined"} onClick={() => setStatus(k.voterId, k.status, "declined", k.name)}>Declinou</button>
                        </>
                      ) : (
                        <span>{{ pending: "sem resposta", accepted: "aceitou", declined: "declinou" }[k.status]}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {o.nominationStatus === "closed" && !o.rounds.length && <p className="text-sm text-base-content/70">Só quem aceitou entra na cédula. Pergunte a cada indicado e registre a resposta.</p>}
          </div>
        )}

        {o.rounds.filter((r) => r.result).map((r) => <RoundResult key={r.id} s={s} office={o} round={r} orgId={orgId} isLast={r === last} />)}

        {!o.elected && (
          <div className="flex flex-wrap items-end gap-2">
            {canNominate && <button type="button" className="btn-primary" onClick={() => act.mutate({ ok: "Indicações abertas", call: () => offices.nominations.open.$post({ param }) })}>Abrir indicações</button>}
            {canRound && (
              <button type="button" className="btn-primary" onClick={() => act.mutate({ ok: "Escrutínio aberto", call: () => offices.rounds.$post({ param }) })}>
                Abrir {o.rounds.length + 1}º escrutínio
              </button>
            )}
            {o.rounds.length < 2 && !roundOpen && !last?.result?.elected && (o.maxNominations === 0 || o.nominationStatus === "closed") && notCandidates.length > 0 && (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (include) act.mutate({ ok: "Candidato incluído", call: () => offices.candidates.$post({ param, json: { voterId: include } }) }, { onSuccess: () => setInclude("") });
                }}
              >
                <label className="grid gap-1">
                  Incluir candidato
                  <select className="w-auto" value={include} onChange={(e) => setInclude(e.target.value)}>
                    <option value="">Escolha…</option>
                    {notCandidates.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </label>
                <button type="submit" className="btn-outline" disabled={!include}>Incluir</button>
              </form>
            )}
          </div>
        )}

        {o.started && (
          <details className="text-sm">
            <summary className="cursor-pointer text-base-content/70">Mais ações</summary>
            <button
              type="button"
              className="btn-error btn-outline mt-2"
              onClick={async () => {
                if (await confirm({ title: `Refazer ${o.name} do zero`, message: "Apaga as indicações, os escrutínios, os votos e o eleito só deste cargo. Os outros cargos ficam como estão. Não dá para desfazer.", confirmLabel: "Refazer do zero", danger: true }))
                  act.mutate({ ok: "Cargo reiniciado do zero", call: () => offices.reset.$post({ param }) });
              }}
            >
              Refazer cargo do zero
            </button>
          </details>
        )}
      </div>
    </section>
  );
}

function RoundResult({ s, office: o, round: r, orgId, isLast }: { s: ElectionState; office: ElectionOffice; round: ElectionOffice["rounds"][number]; orgId: string; isLast: boolean }) {
  const act = useElectionAction(orgId);
  const { confirm } = useFeedback();
  const result = r.result!;
  const majority = o.rule === "absolute" && r.number < 3 ? absoluteMajority(result.total) : null;
  const decides = boardDecides(result, o.rule, r.number);
  const canElect = isLast && !o.elected && !s.stage;
  const eligible = new Set(s.eligible.map((v) => v.id));

  async function elect(id: string, name: string) {
    if (!(await confirm({ title: `Confirmar ${name} como eleito(a) para ${o.name}?`, message: "Antes, confirme que a pessoa aceitou o cargo.", confirmLabel: "Confirmar eleito" }))) return;
    act.mutate({ ok: "Eleito confirmado", call: () => api.orgs[":orgId"].elections[":id"].offices[":officeId"].elect.$post({ param: { orgId, id: s.election.id, officeId: o.id }, json: { voterId: id } }) });
  }

  return (
    <div className="overflow-x-auto">
      <table className="table table-sm">
        <caption className="text-left font-semibold">
          {r.number}º escrutínio · {plural(result.total, "voto", "votos")} · {plural(result.blank, "branco", "brancos")}
          {majority && ` · maioria absoluta: ${majority}`}
        </caption>
        <thead>
          <tr>
            <th scope="col">Candidato</th>
            <th scope="col" className="text-right">Votos</th>
            <th scope="col" className="text-right">%</th>
            {canElect && <th scope="col"><span className="sr-only">Ação</span></th>}
          </tr>
        </thead>
        <tbody>
          {result.lines.map((l) => (
            <tr key={l.id} className={l.id === result.elected ? "font-semibold text-success" : ""}>
              <td>{l.name}{l.id === result.elected && " (venceu)"}</td>
              <td className="text-right tabular-nums">{l.votes}</td>
              <td className="text-right tabular-nums">{pct(l.votes, result.total)}%</td>
              {canElect && (
                <td className="text-right">
                  {(l.id === result.elected || decides) && eligible.has(l.id) && (
                    <button type="button" className="btn-success" onClick={() => elect(l.id, l.name)}>Confirmar eleito</button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {isLast && !result.elected && (
        <p className="text-sm text-base-content/70">
          {decides ? "Sem vencedor pela regra: a mesa decide entre os candidatos." : r.number < 3 ? `Ninguém alcançou a maioria. Abra o ${r.number + 1}º escrutínio.` : ""}
        </p>
      )}
    </div>
  );
}
