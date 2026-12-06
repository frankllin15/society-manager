import { ageOn, boardYears, electionRuleLabels, formatDate, pct, plural, today } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { api, ok } from "../app/api";
import { useAction } from "../app/use-action";
import { useFeedback } from "../components/Feedback";
import { Loading } from "../components/Loading";
import { type ElectionOffice, type ElectionState, electionKey, useElection } from "./layout";

const stateLabel = {
  done: "Concluído",
  running: "Em andamento",
  waiting: "Aguardando a mesa",
  not_started: "Não iniciado",
} as const;
const stateClass = {
  done: "badge-success",
  running: "badge-warning",
  waiting: "badge-info badge-soft",
  not_started: "badge-ghost",
} as const;

export function ElectionPanelPage() {
  const { orgId, electionId } = useParams({ from: "/authed/sociedades/$orgId/eleicoes/$electionId/" });
  const election = useElection(orgId, electionId, { live: true });
  const [chosen, setChosen] = useState<string>();
  // Etapa aberta (até por outro aparelho) vira o cargo em condução e continua sendo depois de fechar, para confirmar o eleito.
  const stageOffice = election.data?.stage?.officeId;
  if (stageOffice && stageOffice !== chosen) setChosen(stageOffice);
  if (election.isPending) return <Loading />;
  if (election.isError)
    return (
      <p role="alert" className="alert alert-error alert-soft">
        {election.error.message}
      </p>
    );
  const s = election.data;
  // Cargo em condução: o da etapa aberta; senão o último conduzido/escolhido; senão o já começado; senão o primeiro pendente.
  const pending = s.offices.filter((o) => o.state !== "done");
  const focus = pending.find((o) => o.id === (stageOffice ?? chosen)) ?? pending.find((o) => o.started) ?? pending[0];
  return (
    <div className="grid gap-6">
      <NowBanner s={s} orgId={orgId} focus={focus} />
      {/* Cargo em condução logo abaixo do "Agora"; os demais seguem na ordem cadastrada. */}
      {(focus ? [focus, ...s.offices.filter((o) => o !== focus)] : s.offices).map((o) => (
        <OfficeCard key={o.id} s={s} office={o} orgId={orgId} focus={o === focus} onChoose={() => setChosen(o.id)} />
      ))}
      {s.offices.some((o) => o.elected && o.mandateRole) && <BoardLaunch s={s} orgId={orgId} />}
    </div>
  );
}

const boardStatus = {
  ok: "pronto para lançar",
  no_person: "sem cadastro de pessoa",
  already_in_board: "já está na diretoria deste ano",
  role_taken: "cargo já ocupado neste ano",
} as const;

// Depois de eleger, lança os eleitos como mandatos da Diretoria (cargo livre; quem não tem acesso entra no cargo igual).
function BoardLaunch({ s, orgId }: { s: ElectionState; orgId: string }) {
  const years = boardYears(today());
  // A eleita costuma ser a do ano seguinte; eleição antiga cai num dos anos que a Diretoria aceita.
  const [year, setYear] = useState(() =>
    Math.min(Math.max(Number(s.election.referenceDate.slice(0, 4)) + 1, years[0]!), years[1]!),
  );
  const act = useAction();
  const param = { orgId, id: s.election.id };
  const preview = useQuery({
    queryKey: [...electionKey(orgId, s.election.id), "board", year],
    queryFn: async () => {
      return ok(api.orgs[":orgId"].elections[":id"].board.$get({ param, query: { year: String(year) } }));
    },
  });
  const ready = preview.data?.filter((r) => r.status === "ok").length ?? 0;
  return (
    <section aria-labelledby="board-launch" className="card card-border bg-base-100">
      <div className="card-body gap-3">
        <h2 id="board-launch" className="m-0">
          Lançar na Diretoria
        </h2>
        <label className="flex items-center gap-2">
          Diretoria de
          <select className="w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        {preview.data && (
          <ul className="grid gap-1">
            {preview.data.map((r) => (
              <li key={r.officeId} className="flex flex-wrap items-center gap-2">
                <strong>{r.office}:</strong> {r.name}
                <span className={`badge badge-sm ${r.status === "ok" ? "badge-success" : "badge-warning badge-soft"}`}>
                  {boardStatus[r.status]}
                </span>
                {r.status === "ok" && !r.userId && (
                  <span className="text-sm text-base-content/70">sem acesso ao sistema: gere na ficha da pessoa</span>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="card-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={!ready || act.isPending}
            onClick={() =>
              act.run({
                ok: `${plural(ready, "mandato incluído", "mandatos incluídos")} na Diretoria de ${year}`,
                call: () => api.orgs[":orgId"].elections[":id"].board.$post({ param, json: { year } }),
              })
            }
          >
            Lançar {plural(ready, "eleito", "eleitos")}
          </button>
        </div>
      </div>
    </section>
  );
}

// Na decisão da Mesa: idade e tempo de sócio dos candidatos, os desempates mais comuns nos estatutos.
function TieBreak({
  orgId,
  electionId,
  candidates,
}: {
  orgId: string;
  electionId: string;
  candidates: { id: string; name: string }[];
}) {
  const voters = useQuery({
    queryKey: [...electionKey(orgId, electionId), "voters"],
    queryFn: async () => ok(api.orgs[":orgId"].elections[":id"].voters.$get({ param: { orgId, id: electionId } })),
  });
  if (!voters.data) return null;
  const byId = new Map(voters.data.voters.map((v) => [v.id, v]));
  return (
    <table className="table table-sm w-auto">
      <caption className="text-left text-sm">Para o desempate</caption>
      <thead>
        <tr>
          <th scope="col">Candidato</th>
          <th scope="col">Sócio desde</th>
          <th scope="col">Idade</th>
        </tr>
      </thead>
      <tbody>
        {candidates.map((c) => {
          const v = byId.get(c.id);
          return (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>{v?.memberSince ? formatDate(v.memberSince) : "—"}</td>
              <td>{v?.birthDate ? `${ageOn(v.birthDate, today())} anos` : "—"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// Faixa "Agora": o único lugar com a próxima ação da mesa — abrir, encerrar ou confirmar o eleito.
function NowBanner({ s, orgId, focus }: { s: ElectionState; orgId: string; focus?: ElectionOffice }) {
  const act = useAction();
  const { confirm } = useFeedback();
  const [pick, setPick] = useState("");
  const [note, setNote] = useState("");
  const param = { orgId, id: s.election.id };
  const stage = s.stage;

  if (!stage) {
    const info = (text: string) => (
      <section aria-label="Agora" className="alert alert-info alert-soft">
        <span>{text}</span>
      </section>
    );
    if (!s.offices.length) return info("Cadastre os cargos na aba Cadastro.");
    if (!focus)
      return info(
        s.offices.some((o) => o.mandateRole)
          ? "Todos os cargos estão preenchidos. Lance os eleitos na Diretoria, abaixo, e confira o Relatório."
          : "Todos os cargos estão preenchidos. Confira o Relatório.",
      );
    const office = focus;
    const next = nextAction(office);
    // Confirmar o eleito não depende de presentes; abrir etapa sem ninguém, sim.
    if (s.quorum.present === 0 && next.kind !== "elect")
      return info("Ninguém credenciado ainda. Entregue os códigos: ao entrar com o código, a pessoa fica presente.");
    const picked = next.kind === "elect" ? next.candidates.find((c) => c.id === pick) : undefined;
    const offices = api.orgs[":orgId"].elections[":id"].offices[":officeId"];
    const officeParam = { ...param, officeId: office.id };
    async function elect(id: string, name: string) {
      if (
        !(await confirm({
          title: `Confirmar a eleição de ${name} para ${office.name}?`,
          message: "Antes, confirme que a pessoa aceitou o cargo.",
          confirmLabel: "Confirmar eleito",
        }))
      )
        return;
      act.run(
        {
          ok: "Eleito confirmado",
          call: () =>
            offices.elect.$post({ param: officeParam, json: { voterId: id, ...(note.trim() ? { note } : {}) } }),
        },
        { onSuccess: () => setNote("") },
      );
    }
    return (
      <section aria-labelledby="now-title" className="card border-2 border-primary bg-base-100">
        <div className="card-body gap-3">
          <p className="m-0 text-sm text-base-content/70">Próximo passo</p>
          <h2 id="now-title" className="m-0">
            {office.name} · {next.title}
          </h2>
          <p className="m-0">{next.hint}</p>
          {next.kind === "elect" && !next.byRule && (
            <>
              <TieBreak orgId={orgId} electionId={s.election.id} candidates={next.candidates} />
              <label className="grid max-w-xl gap-1">
                Critério da mesa
                <input
                  value={note}
                  maxLength={200}
                  placeholder="Ex.: mais tempo de sócio, conforme o estatuto"
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            </>
          )}
          <div className="card-actions">
            {next.kind === "nominations" && (
              <button
                type="button"
                className="btn-primary"
                disabled={act.isPending}
                onClick={() =>
                  act.run({
                    ok: "Indicações abertas",
                    call: () => offices.nominations.open.$post({ param: officeParam }),
                  })
                }
              >
                Abrir indicações
              </button>
            )}
            {next.kind === "round" && (
              <button
                type="button"
                className="btn-primary"
                disabled={act.isPending}
                onClick={() =>
                  act.run({ ok: "Escrutínio aberto", call: () => offices.rounds.$post({ param: officeParam }) })
                }
              >
                Abrir {next.number}º escrutínio
              </button>
            )}
            {next.kind === "round" && office.workflow.acclaim.ok && (
              <button
                type="button"
                disabled={act.isPending}
                onClick={() => {
                  const name = office.workflow.acclaim.ok ? office.workflow.acclaim.voter.name : "";
                  act.run({
                    ok: `${name}: eleição por aclamação registrada`,
                    call: () => offices.acclaim.$post({ param: officeParam }),
                    confirm: {
                      title: `Eleger ${name} por aclamação?`,
                      message: `${name} é o único candidato que aceitou. Use a aclamação só se o estatuto ou a assembleia permitirem; senão, abra o escrutínio. O relatório da eleição registra que foi por aclamação.`,
                      confirmLabel: "Eleger por aclamação",
                    },
                  });
                }}
              >
                Eleger por aclamação
              </button>
            )}
            {next.kind === "elect" &&
              (next.candidates.length <= 4 ? (
                next.candidates.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="btn-success"
                    disabled={act.isPending}
                    onClick={() => elect(c.id, c.name)}
                  >
                    Confirmar {c.name}
                  </button>
                ))
              ) : (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (picked) elect(picked.id, picked.name);
                  }}
                >
                  <label className="grid gap-1">
                    Eleição confirmada
                    <select className="w-auto" value={picked?.id ?? ""} onChange={(e) => setPick(e.target.value)}>
                      <option value="">Escolha…</option>
                      {next.candidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="btn-success" disabled={!picked || act.isPending}>
                    Confirmar eleito
                  </button>
                </form>
              ))}
          </div>
        </div>
      </section>
    );
  }

  const verb = stage.kind === "round" ? "votaram" : "indicaram";
  const title =
    stage.kind === "round"
      ? `${stage.officeName} · ${stage.number}º escrutínio aberto`
      : `${stage.officeName} · indicações abertas`;
  async function close() {
    if (!stage) return;
    const missing = stage.missing.length;
    const message = missing
      ? `Ainda faltam ${plural(missing, "presente", "presentes")}: ${stage.missing.join(", ")}. Quem não enviou até agora fica de fora desta etapa. Encerrar mesmo assim?`
      : "Todos os presentes já enviaram. Encerrar agora?";
    if (
      !(await confirm({
        title: stage.kind === "round" ? "Fechar e apurar" : "Encerrar indicações",
        message,
        confirmLabel: "Encerrar",
      }))
    )
      return;
    if (stage.kind === "round")
      act.run({
        ok: "Escrutínio apurado",
        call: () =>
          api.orgs[":orgId"].elections[":id"].rounds[":roundId"].close.$post({
            param: { ...param, roundId: stage.roundId },
          }),
      });
    else
      act.run({
        ok: "Indicações encerradas",
        call: () =>
          api.orgs[":orgId"].elections[":id"].offices[":officeId"].nominations.close.$post({
            param: { ...param, officeId: stage.officeId },
          }),
      });
  }

  return (
    <section aria-label="Agora" className="card border-2 border-warning bg-base-100">
      <div className="card-body gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0">{title}</h2>
          <span className="badge badge-warning">● ao vivo</span>
        </div>
        <p className="text-3xl font-bold tabular-nums">
          {stage.done}{" "}
          <span className="text-lg font-normal text-base-content/70">
            de {s.quorum.present} já {verb}
          </span>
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

type Next =
  | { kind: "nominations" | "stuck"; title: string; hint: string }
  | { kind: "round"; number: number; title: string; hint: string }
  | { kind: "elect"; byRule: boolean; candidates: { id: string; name: string }[]; title: string; hint: string };

// O passo vem pronto da API (fluxo do Cargo); aqui só o texto para a Mesa.
function nextAction(o: ElectionOffice): Next {
  const next = o.workflow.next;
  switch (next.kind) {
    case "nominations":
      return {
        kind: "nominations",
        title: "indicações",
        hint: "Os presentes indicam nomes pelo celular. Depois, a mesa registra quem aceitou.",
      };
    case "elect":
      return next.byRule
        ? {
            kind: "elect",
            byRule: true,
            candidates: next.candidates,
            title: "confirmar o eleito",
            hint: `${next.candidates[0]!.name} venceu o ${next.round}º escrutínio. Confirme que aceitou o cargo; se declinar, marque "Declinou" no cargo, abaixo.`,
          }
        : {
            kind: "elect",
            byRule: false,
            candidates: next.candidates,
            title: "a mesa decide",
            hint: "Sem vencedor pela regra: a mesa escolhe entre os candidatos. Registre o critério usado (ex.: mais tempo de sócio, mais idade): ele vai para o relatório.",
          };
    case "round": {
      const { number, reason } = next;
      const last = number - 1;
      const hint = {
        first:
          o.maxNominations > 0
            ? "Antes, registre no cargo, abaixo, quem aceitou a indicação: só eles entram na cédula."
            : "Todos os elegíveis entram na cédula.",
        winner_unavailable: `Quem venceu o ${last}º escrutínio não pode assumir (declinou, já tem outro cargo nesta eleição ou não pode ser votado). Abra um novo escrutínio sem essa pessoa.`,
        no_majority: `Ninguém alcançou a maioria no ${last}º escrutínio.${number <= 2 ? " Se preciso, inclua candidatos no cargo, abaixo." : " Concorrem só os finalistas."}`,
      }[reason];
      return { kind: "round", number, title: `${number}º escrutínio`, hint };
    }
    default:
      return {
        kind: "stuck",
        title: "limite de escrutínios",
        hint: "Ninguém que possa assumir venceu em 3 escrutínios. Em Mais ações, no cargo abaixo, refaça o cargo do zero.",
      };
  }
}

function OfficeCard({
  s,
  office: o,
  orgId,
  focus,
  onChoose,
}: {
  s: ElectionState;
  office: ElectionOffice;
  orgId: string;
  focus: boolean;
  onChoose: () => void;
}) {
  const act = useAction();
  const { confirm } = useFeedback();
  const [include, setInclude] = useState("");
  const param = { orgId, id: s.election.id, officeId: o.id };
  const offices = api.orgs[":orgId"].elections[":id"].offices[":officeId"];
  const editable = o.workflow.setCandidacy.ok;
  const notCandidates = o.workflow.include.ok ? o.workflow.include.voters : [];
  const steps = [
    ...(o.maxNominations > 0 ? ["Indicação"] : []),
    "1º escrutínio",
    "2º escrutínio",
    "3º escrutínio",
    "Eleito",
  ];
  const reached = (o.maxNominations > 0 && o.nominationStatus ? 1 : 0) + o.rounds.length + (o.elected ? 1 : 0);

  function setStatus(voterId: string, current: string, status: "accepted" | "declined", name: string) {
    // 2º clique no mesmo botão volta para "sem resposta".
    const next = current === status ? "pending" : status;
    act.run({
      ok: `${name}: ${next === "accepted" ? "aceitou" : next === "declined" ? "declinou" : "sem resposta"}`,
      call: () => offices.candidacies[":voterId"].$put({ param: { ...param, voterId }, json: { status: next } }),
    });
  }

  const record = (
    <>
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
                    {editable ? (
                      <>
                        <button
                          type="button"
                          className={k.status === "accepted" ? "btn-success" : "btn-outline"}
                          aria-pressed={k.status === "accepted"}
                          onClick={() => setStatus(k.voterId, k.status, "accepted", k.name)}
                        >
                          Aceitou
                        </button>
                        <button
                          type="button"
                          className={k.status === "declined" ? "btn-error" : "btn-outline"}
                          aria-pressed={k.status === "declined"}
                          onClick={() => setStatus(k.voterId, k.status, "declined", k.name)}
                        >
                          Declinou
                        </button>
                      </>
                    ) : (
                      <span>{{ pending: "sem resposta", accepted: "aceitou", declined: "declinou" }[k.status]}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {editable && o.nominationStatus === "closed" && !o.rounds.length && (
            <p className="text-sm text-base-content/70">
              Só quem aceitou entra na cédula. Pergunte a cada indicado e registre a resposta.
            </p>
          )}
        </div>
      )}
      {o.rounds
        .filter((r) => r.result)
        .map((r) => (
          <RoundResult key={r.id} round={r} />
        ))}
    </>
  );

  return (
    <section
      aria-labelledby={`office-${o.id}`}
      className={`card bg-base-100 ${focus ? "border-2 border-primary" : "card-border"}`}
    >
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`office-${o.id}`} className="m-0">
            {o.name}
          </h2>
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-base-content/70">{electionRuleLabels[o.rule]}</span>
            {focus && <span className="badge badge-primary">Em condução</span>}
            <span className={`badge ${stateClass[o.state]}`}>{stateLabel[o.state]}</span>
            {!focus && !o.elected && !s.stage && (
              <button type="button" className="btn-outline btn-sm" onClick={onChoose}>
                Conduzir este cargo
              </button>
            )}
          </span>
        </div>

        {o.elected ? (
          <>
            <p className="flex items-center gap-2 text-lg font-semibold text-success">
              <CheckCircle2 aria-hidden className="size-6" /> Eleição de {o.elected.name}
            </p>
            <details className="text-sm">
              <summary className="cursor-pointer text-base-content/70">Ver indicações e apuração</summary>
              <div className="mt-2 grid gap-4">{record}</div>
            </details>
          </>
        ) : (
          <>
            <ul className="steps steps-horizontal w-full overflow-x-auto text-xs" aria-label="Etapas do cargo">
              {steps.map((st, i) => (
                <li key={st} className={`step ${i < reached ? "step-primary" : ""}`}>
                  {st}
                </li>
              ))}
            </ul>
            {record}
          </>
        )}

        {notCandidates.length > 0 && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (include)
                act.run(
                  {
                    ok: "Candidato incluído",
                    call: () => offices.candidates.$post({ param, json: { voterId: include } }),
                  },
                  { onSuccess: () => setInclude("") },
                );
            }}
          >
            <label className="grid gap-1">
              Incluir candidato
              <select className="w-auto" value={include} onChange={(e) => setInclude(e.target.value)}>
                <option value="">Escolha…</option>
                {notCandidates.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn-outline" disabled={!include}>
              Incluir
            </button>
          </form>
        )}

        {o.started && (
          <details className="text-sm">
            <summary className="cursor-pointer text-base-content/70">Mais ações</summary>
            <button
              type="button"
              className="btn-error btn-outline mt-2"
              onClick={async () => {
                if (
                  await confirm({
                    title: `Refazer ${o.name} do zero`,
                    message:
                      "Apaga as indicações, os escrutínios, os votos e o eleito só deste cargo. Os outros cargos ficam como estão. Não dá para desfazer.",
                    confirmLabel: "Refazer do zero",
                    danger: true,
                  })
                )
                  act.run({ ok: "Cargo reiniciado do zero", call: () => offices.reset.$post({ param }) });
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

function RoundResult({ round: r }: { round: ElectionOffice["rounds"][number] }) {
  const result = r.result!;
  const majority = result.threshold;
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
            <th scope="col" className="text-right">
              Votos
            </th>
            <th scope="col" className="text-right">
              %
            </th>
          </tr>
        </thead>
        <tbody>
          {result.lines.map((l) => (
            <tr key={l.id} className={l.id === result.elected ? "font-semibold text-success" : ""}>
              <td>
                {l.name}
                {l.id === result.elected && " (venceu)"}
              </td>
              <td className="text-right tabular-nums">{l.votes}</td>
              <td className="text-right tabular-nums">{pct(l.votes, result.total)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
