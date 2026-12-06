import { expect, test } from "bun:test";
import { tally } from "./election";
import {
  type ElectionSnapshot,
  electProblem,
  includeProblem,
  type OfficeSnapshot,
  officeWorkflow,
} from "./office-workflow";

const people = [
  { id: "ana", name: "Ana" },
  { id: "bia", name: "Bia" },
  { id: "caio", name: "Caio" },
  { id: "duda", name: "Duda" },
];
const free: ElectionSnapshot = { eligible: people, stage: null };
const office = (o: Partial<OfficeSnapshot> = {}): OfficeSnapshot => ({
  id: "pres",
  name: "Presidente",
  rule: "absolute",
  maxNominations: 0,
  nominationStatus: null,
  elected: null,
  candidacies: [],
  nominees: [],
  rounds: [],
  ...o,
});
const accepted = (...ids: string[]) => ids.map((voterId) => ({ voterId, status: "accepted" as const }));
// Escrutínio apurado com os votos dados (id do candidato por voto).
const closed = (number: number, votes: string[], candidates = people) => ({
  id: `r${number}`,
  number,
  open: false,
  result: tally({ votes, candidates, rule: "absolute", round: number }),
});

test("without Indicação every Elegível runs in the 1st Escrutínio, except who declined", () => {
  const w = officeWorkflow(office({ candidacies: [{ voterId: "bia", status: "declined" }] }), free);
  expect(w.state).toBe("not_started");
  expect(w.next).toEqual({ kind: "round", number: 1, reason: "first" });
  // Quem não declinou passa a contar como aceito.
  expect(w.openRound).toEqual({
    ok: true,
    number: 1,
    candidates: ["ana", "caio", "duda"],
    accept: ["ana", "caio", "duda"],
  });
});

test("with Indicação the ballot waits for the nominations to close and takes only who accepted", () => {
  expect(officeWorkflow(office({ maxNominations: 2 }), free).next).toEqual({ kind: "nominations" });
  const open = officeWorkflow(office({ maxNominations: 2, nominationStatus: "open" }), {
    ...free,
    stage: { kind: "nomination", officeId: "pres" },
  });
  expect(open.state).toBe("running");
  expect(open.openRound).toEqual({ ok: false, message: "Há indicações abertas nesta eleição" });
  // Os indicados Elegíveis ficam sem resposta; quem não é Elegível fica de fora.
  const nominated = officeWorkflow(office({ maxNominations: 2, nominationStatus: "open", nominees: ["bia", "zeca"] }), {
    ...free,
    stage: { kind: "nomination", officeId: "pres" },
  });
  expect(nominated.closeNominations).toEqual({ ok: true, pending: ["bia"] });
  const ready = officeWorkflow(
    office({
      maxNominations: 2,
      nominationStatus: "closed",
      candidacies: [...accepted("ana", "caio"), { voterId: "bia", status: "pending" }],
    }),
    free,
  );
  expect(ready.openRound).toEqual({ ok: true, number: 1, candidates: ["ana", "caio"], accept: [] });
});

test("only one Etapa is open per election", () => {
  const w = officeWorkflow(office({ maxNominations: 1 }), { ...free, stage: { kind: "round", officeId: "vice" } });
  expect(w.openNominations).toEqual({ ok: false, message: "Já existe um escrutínio aberto nesta eleição" });
  expect(w.openRound).toEqual({ ok: false, message: "Já existe um escrutínio aberto nesta eleição" });
});

test("no majority leads to the next Escrutínio; the 3rd is between the Finalistas who can still take office", () => {
  const two = [closed(1, ["ana", "bia", "caio", "duda"]), closed(2, ["ana", "ana", "bia", "caio", "caio", "duda"])];
  const o = office({
    candidacies: [...accepted("ana", "bia", "duda"), { voterId: "caio", status: "declined" }],
    rounds: two,
  });
  const w = officeWorkflow(o, free);
  expect(w.next).toEqual({ kind: "round", number: 3, reason: "no_majority" });
  // Caio empatou em 1º, mas declinou: os Finalistas são Ana e os empatados logo abaixo dela.
  expect(w.openRound).toEqual({ ok: true, number: 3, candidates: ["ana", "bia", "duda"], accept: [] });
});

test("the winner by the rule is confirmed; a winner who cannot take office sends the Cargo to a new Escrutínio", () => {
  const won = office({ candidacies: accepted("ana", "bia"), rounds: [closed(1, ["ana", "ana", "bia"])] });
  expect(officeWorkflow(won, free).next).toEqual({
    kind: "elect",
    round: 1,
    byRule: true,
    candidates: [{ id: "ana", name: "Ana" }],
  });
  expect(electProblem(won, free, { id: "bia", name: "Bia" })).toBe("Pela regra, esta pessoa não venceu o escrutínio");

  const declined = { ...won, candidacies: [{ voterId: "ana", status: "declined" as const }, ...accepted("bia")] };
  expect(officeWorkflow(declined, free).next).toEqual({ kind: "round", number: 2, reason: "winner_unavailable" });
  expect(electProblem(declined, free, { id: "ana", name: "Ana" })).toBe("Ana declinou o cargo");
  expect(electProblem(won, { ...free, eligible: people.slice(1) }, { id: "ana", name: "Ana" })).toMatch(
    /não está elegível/,
  );
});

test("without a winner in the 3rd Escrutínio the Mesa decides; after it, the Cargo is stuck", () => {
  const rounds = [closed(1, ["ana", "bia"]), closed(2, ["ana", "bia"]), closed(3, ["ana", "bia"])];
  const w = officeWorkflow(office({ candidacies: accepted("ana", "bia"), rounds }), free);
  expect(w.next).toMatchObject({ kind: "elect", round: 3, byRule: false });
  expect(w.openRound).toEqual({ ok: false, message: "Limite de 3 escrutínios. Confirme o eleito ou refaça o cargo." });
  const nobody = officeWorkflow(office({ candidacies: accepted("ana", "bia"), rounds }), { ...free, eligible: [] });
  expect(nobody.next).toEqual({ kind: "stuck" });
});

test("Aceites and inclusions wait for the Escrutínio to close and stop at the 2nd; inclusion also waits for the Indicação", () => {
  const voting = office({ rounds: [{ id: "r1", number: 1, open: true, result: null }] });
  expect(officeWorkflow(voting, free).setCandidacy).toEqual({ ok: false, message: "Feche o escrutínio antes" });
  expect(officeWorkflow(voting, free).closeRound).toEqual({ ok: true, roundId: "r1" });
  expect(includeProblem(voting, free, "ana")).toBe("Feche o escrutínio antes");

  const nominating = office({ maxNominations: 1, nominationStatus: "open" });
  expect(includeProblem(nominating, free, "ana")).toBe("Encerre as indicações antes");
  expect(includeProblem(office({ maxNominations: 1 }), free, "ana")).toBe("Abra e encerre as indicações antes");

  // Vencedor aguardando confirmação: a Mesa ainda pode incluir alguém para o caso de ele declinar.
  const pending = office({ candidacies: accepted("ana", "bia"), rounds: [closed(1, ["ana", "ana", "bia"])] });
  expect(officeWorkflow(pending, free).include).toEqual({ ok: true, voters: people.slice(2) });
  expect(includeProblem(pending, { ...free, eligible: [] }, "caio")).toBe("Pessoa não elegível");

  const second = { ...pending, rounds: [...pending.rounds, closed(2, ["ana", "bia"])] };
  expect(includeProblem(second, free, "caio")).toBe("Só é possível incluir candidatos antes do 2º escrutínio");
});

test("a started Cargo is not removed, but can always be redone from zero", () => {
  const w = officeWorkflow(office({ rounds: [{ id: "r1", number: 1, open: true, result: null }] }), free);
  expect(w.remove.ok).toBe(false);
  expect(w.reset.ok).toBe(true);
  expect(officeWorkflow(office(), free).remove.ok).toBe(true);
});

test("an elected Cargo is done and refuses every step", () => {
  const w = officeWorkflow(office({ elected: { id: "ana" }, rounds: [closed(1, ["ana"])] }), free);
  expect(w.state).toBe("done");
  expect(w.next).toEqual({ kind: "done" });
  expect([w.openRound.ok, w.setCandidacy.ok, w.include.ok]).toEqual([false, false, false]);
});

test("the tally carries its threshold: absolute majority until the 2nd Escrutínio, none after", () => {
  expect(closed(1, ["ana", "bia", "caio"]).result.threshold).toBe(2);
  expect(closed(3, ["ana", "bia", "caio"]).result.threshold).toBeNull();
});

test("acclamation: only one accepted candidate, nominations closed and no Escrutínio yet", () => {
  const one = office({ maxNominations: 2, nominationStatus: "closed", candidacies: accepted("bia") });
  expect(officeWorkflow(one, free).acclaim).toEqual({ ok: true, voter: { id: "bia", name: "Bia" } });

  const two = office({ maxNominations: 2, nominationStatus: "closed", candidacies: accepted("bia", "caio") });
  expect(officeWorkflow(two, free).acclaim.ok).toBe(false);
  expect(officeWorkflow({ ...one, nominationStatus: "open" }, free).acclaim.ok).toBe(false);
  expect(officeWorkflow({ ...one, rounds: [closed(1, ["bia"])] }, free).acclaim.ok).toBe(false);
  // Quem aceitou mas já foi eleito em outro cargo não conta.
  expect(officeWorkflow(one, { ...free, eligible: people.filter((p) => p.id !== "bia") }).acclaim.ok).toBe(false);
});
