// Fluxo de um Cargo na eleição: Indicação → Aceites → até 3 Escrutínios → eleito. Sem banco: a API grava conforme
// a resposta daqui, e o painel, o Telão e o relatório só desenham o que ela diz.
import { boardDecides, type ElectionRule, finalists, type OfficeState, type TallyResult } from "./election";

export interface OfficeSnapshot {
  id: string;
  name: string;
  rule: ElectionRule;
  maxNominations: number;
  nominationStatus: "open" | "closed" | null;
  elected: { id: string } | null;
  candidacies: { voterId: string; status: "pending" | "accepted" | "declined" }[];
  /** Quem foi indicado nas Indicações do Cargo, sem repetição. */
  nominees: string[];
  /** Em ordem de número; o resultado só existe depois de apurado. */
  rounds: { id: string; number: number; open: boolean; result: TallyResult | null }[];
}

export interface ElectionSnapshot {
  eligible: { id: string; name: string }[];
  /** A Etapa aberta na eleição, de qualquer Cargo. */
  stage: { kind: "nomination" | "round"; officeId: string } | null;
}

export type Command<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const no = (message: string) => ({ ok: false as const, message });
const yes = <T extends object>(data: T) => ({ ok: true as const, ...data });

type Person = { id: string; name: string };
export type NextStep =
  | { kind: "done" }
  | { kind: "nominations" }
  | { kind: "round"; number: number; reason: "first" | "no_majority" | "winner_unavailable" }
  | { kind: "elect"; round: number; byRule: boolean; candidates: Person[] }
  | { kind: "stuck" };

const officeState = (o: { id: string; done: boolean; started: boolean }, stageOfficeId?: string | null): OfficeState =>
  o.done ? "done" : o.id === stageOfficeId ? "running" : o.started ? "waiting" : "not_started";

const started = (o: OfficeSnapshot) => !!o.nominationStatus || o.rounds.length > 0;
const roundOpen = (o: OfficeSnapshot) => o.rounds.some((r) => r.open);

// Só uma Etapa aberta por eleição.
function stageProblem(e: ElectionSnapshot) {
  if (!e.stage) return null;
  return e.stage.kind === "round"
    ? "Já existe um escrutínio aberto nesta eleição"
    : "Há indicações abertas nesta eleição";
}

function openNominations(o: OfficeSnapshot, e: ElectionSnapshot): Command {
  if (o.elected || o.nominationStatus || o.maxNominations === 0) return no("Indicações indisponíveis para este cargo");
  const busy = stageProblem(e);
  return busy ? no(busy) : yes({});
}

/** Abrir o Escrutínio: o número, a cédula e quem passa a contar como aceito (sem Indicação, os Elegíveis sem resposta). */
function openRound(
  o: OfficeSnapshot,
  e: ElectionSnapshot,
): Command<{ number: number; candidates: string[]; accept: string[] }> {
  if (o.elected) return no("Cargo já preenchido");
  const busy = stageProblem(e);
  if (busy) return no(busy);
  const last = o.rounds.at(-1);
  const number = o.rounds.length + 1;
  if (number > 3) return no("Limite de 3 escrutínios. Confirme o eleito ou refaça o cargo.");
  if (number === 1 && o.maxNominations > 0 && o.nominationStatus !== "closed") return no("Feche as indicações antes");
  // Só quem aceitou entra na cédula; sem Indicação, no 1º Escrutínio todo Elegível concorre (menos quem já declinou).
  const status = new Map(o.candidacies.map((k) => [k.voterId, k.status]));
  const everyone = number === 1 && o.maxNominations === 0;
  let candidates = e.eligible
    .map((v) => v.id)
    .filter((id) => status.get(id) === "accepted" || (everyone && !status.has(id)));
  if (number === 3) {
    // Quem declinou ou ficou inelegível sai antes do corte: os Finalistas são os 2 mais votados que restam.
    const cut = new Set(finalists(last!.result!.lines.filter((l) => candidates.includes(l.id))));
    candidates = candidates.filter((id) => cut.has(id));
  }
  if (!candidates.length) return no("Nenhum candidato disponível");
  const accept = everyone ? e.eligible.map((v) => v.id).filter((id) => !status.has(id)) : [];
  return yes({ number, candidates, accept });
}

/** Aclamação: com um só candidato aceito, antes de qualquer Escrutínio, a Mesa pode eleger sem votação.
 *  É opção da Mesa, para quando o estatuto ou a assembleia permitem; senão, segue o Escrutínio normal. */
function acclaim(o: OfficeSnapshot, e: ElectionSnapshot): Command<{ voter: Person }> {
  if (o.elected) return no("Cargo já preenchido");
  if (o.rounds.length) return no("A votação deste cargo já começou");
  const busy = stageProblem(e);
  if (busy) return no(busy);
  if (o.maxNominations > 0 && o.nominationStatus !== "closed") return no("Feche as indicações antes");
  const accepted = o.candidacies
    .filter((k) => k.status === "accepted")
    .map((k) => e.eligible.find((v) => v.id === k.voterId))
    .filter((v) => !!v);
  if (accepted.length !== 1) return no("Aclamação só com um único candidato aceito");
  return yes({ voter: accepted[0]! });
}

/** Por que esta pessoa não pode ser confirmada no Cargo agora; null quando pode. */
export function electProblem(o: OfficeSnapshot, e: ElectionSnapshot, voter: Person): string | null {
  if (o.elected) return "Cargo já preenchido";
  // Só vale o último Escrutínio do Cargo, já apurado.
  const last = o.rounds.at(-1);
  if (!last?.result) return "Apure o escrutínio antes de confirmar o eleito";
  const r = last.result;
  if (!r.lines.some((l) => l.id === voter.id)) return "Esta pessoa não concorreu no último escrutínio deste cargo";
  if (r.elected !== voter.id && !boardDecides(r, o.rule, last.number))
    return "Pela regra, esta pessoa não venceu o escrutínio";
  if (o.candidacies.some((k) => k.voterId === voter.id && k.status === "declined"))
    return `${voter.name} declinou o cargo`;
  if (!e.eligible.some((v) => v.id === voter.id))
    return `${voter.name} não está elegível (já tem outro cargo nesta eleição ou não pode ser votado)`;
  return null;
}

// Aceites e inclusões mudam a próxima cédula: não com o Escrutínio do Cargo aberto, nem depois do eleito.
function candidacyProblem(o: OfficeSnapshot) {
  if (o.elected) return "Cargo já preenchido";
  if (roundOpen(o)) return "Feche o escrutínio antes";
  return null;
}

function includeGate(o: OfficeSnapshot) {
  const problem = candidacyProblem(o);
  if (problem) return problem;
  if (o.rounds.length >= 2) return "Só é possível incluir candidatos antes do 2º escrutínio";
  // Com Indicação, a Mesa inclui depois que ela termina; antes, quem quer concorrer é indicado.
  if (o.nominationStatus === "open") return "Encerre as indicações antes";
  if (o.maxNominations > 0 && !o.nominationStatus) return "Abra e encerre as indicações antes";
  return null;
}

/** Por que a Mesa não pode incluir esta pessoa como candidata; null quando pode. */
export function includeProblem(o: OfficeSnapshot, e: ElectionSnapshot, voterId: string): string | null {
  return includeGate(o) ?? (e.eligible.some((v) => v.id === voterId) ? null : "Pessoa não elegível");
}

function nextStep(o: OfficeSnapshot, electable: Person[]): NextStep {
  if (o.elected) return { kind: "done" };
  if (o.maxNominations > 0 && !o.nominationStatus) return { kind: "nominations" };
  const last = o.rounds.at(-1);
  const r = last?.result;
  const decided = !!last && !!r && (!!r.elected || boardDecides(r, o.rule, last.number));
  if (decided && electable.length)
    return { kind: "elect", round: last.number, byRule: !!r.elected, candidates: electable };
  const number = o.rounds.length + 1;
  if (number > 3) return { kind: "stuck" };
  // Vencedor que não pode assumir (declinou, já eleito em outro Cargo, não votável): segue para novo Escrutínio sem ele.
  return { kind: "round", number, reason: !last ? "first" : decided ? "winner_unavailable" : "no_majority" };
}

/** Tudo o que a Mesa pode fazer com o Cargo agora, com o motivo de cada recusa. */
export function officeWorkflow(o: OfficeSnapshot, e: ElectionSnapshot) {
  const last = o.rounds.at(-1);
  const isStarted = started(o);
  const electable = (last?.result?.lines ?? [])
    .filter((l) => !electProblem(o, e, l))
    .map(({ id, name }) => ({ id, name }));
  const accepted = new Set(o.candidacies.filter((k) => k.status === "accepted").map((k) => k.voterId));
  const gate = includeGate(o);
  const candidacy = candidacyProblem(o);
  return {
    state: officeState({ id: o.id, done: !!o.elected, started: isStarted }, e.stage?.officeId),
    started: isStarted,
    next: nextStep(o, electable),
    openNominations: openNominations(o, e),
    // Todo indicado Elegível fica sem resposta; só entra na cédula depois que a Mesa registra o Aceite.
    closeNominations:
      o.nominationStatus === "open"
        ? yes({ pending: o.nominees.filter((id) => e.eligible.some((v) => v.id === id)) })
        : no("Indicações não estão abertas"),
    openRound: openRound(o, e),
    acclaim: acclaim(o, e),
    closeRound: last?.open ? yes({ roundId: last.id }) : no("Escrutínio não está aberto"),
    setCandidacy: candidacy ? no(candidacy) : yes({}),
    include: gate ? no(gate) : yes({ voters: e.eligible.filter((v) => !accepted.has(v.id)) }),
    remove: isStarted
      ? no(`A votação de ${o.name} já começou. Para recomeçar, use "Refazer cargo do zero" no Painel.`)
      : yes({}),
    // Saída de emergência da Mesa: vale sempre, até com Escrutínio aberto.
    reset: yes({}),
  };
}
export type OfficeWorkflow = ReturnType<typeof officeWorkflow>;
