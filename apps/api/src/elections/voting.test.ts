import { afterAll, beforeAll, expect, test } from "bun:test";
import { createFixture, refusalOf } from "../platform/test-fixture";
import * as mesa from "./mesa";
import { checkIn, nominate, type Voter, vote, voterByCode } from "./voting";

// O eleitor pelo module, sem HTTP: o que conta como presença, Indicação e voto, e cada recusa da tela do eleitor.
const f = createFixture();
let org = "";
let user = "";
let election = "";
let office = "";
const actor = () => ({ orgId: org, mandate: { userId: user } });
const voters: Record<string, Voter> = {};
let ip = 0;
const byName = async (name: string) => {
  const v = (await mesa.electionVoters(org, election)).voters.find((x) => x.name === name)!;
  return voterByCode(v.code.toLowerCase(), `10.9.0.${++ip}`);
};

beforeAll(async () => {
  org = await f.org("Org votação");
  user = await f.user(org, "president");
  for (const name of ["Ana", "Bia", "Caio"])
    await f.person(org, name, { membership: { type: "active", since: "2020-01-01" } });
  election = await mesa.createElection(actor(), { name: "Eleição", referenceDate: "2026-01-31" });
  office = (await mesa.electionDetail(org, election)).offices[0]!.id;
  for (const name of ["Ana", "Bia", "Caio"]) voters[name] = await byName(name);
});
afterAll(() => f.cleanup());

test("the code is found in any case and spacing; a wrong code is refused", async () => {
  expect(voters.Ana!.name).toBe("Ana");
  expect(await refusalOf(voterByCode("ZZZZZZ", "10.9.1.1"))).toBe("voter_unknown");
});

test("a voter who has not checked in cannot nominate; entering with the code checks in, and entering again keeps it", async () => {
  expect(await refusalOf(nominate(voters.Ana!, office, [voters.Bia!.id]))).toBe("vote_absent");
  for (const name of ["Ana", "Bia", "Caio"]) await checkIn(voters[name]!);
  expect((await byName("Ana")).present).toBe(true);
  const again = await checkIn(await byName("Ana"));
  expect(again.voter.present).toBe(true);
});

test("Indicação: only while open, within the limit, of eligible voters, once", async () => {
  expect(await refusalOf(nominate(voters.Ana!, office, [voters.Bia!.id]))).toBe("vote_closed");
  await mesa.openNominations(actor(), election, office);
  expect(
    await refusalOf(
      nominate(voters.Ana!, office, [voters.Ana!.id, voters.Bia!.id, voters.Caio!.id, crypto.randomUUID()]),
    ),
  ).toBe("vote_limit");
  expect(await refusalOf(nominate(voters.Ana!, office, [crypto.randomUUID()]))).toBe("vote_candidate");
  await nominate(voters.Ana!, office, [voters.Bia!.id]);
  expect(await refusalOf(nominate(voters.Ana!, office, [voters.Caio!.id]))).toBe("vote_duplicate");
});

test("voto: only in the open Escrutínio, for a candidate or blank, once per voter", async () => {
  await mesa.closeNominations(actor(), election, office);
  await mesa.setCandidacy(actor(), election, office, voters.Bia!.id, "accepted");
  await mesa.openRound(actor(), election, office);
  const round = (await mesa.electionDetail(org, election)).offices[0]!.rounds[0]!.id;

  expect(await refusalOf(vote(voters.Ana!, crypto.randomUUID(), voters.Bia!.id))).toBe("vote_closed");
  expect(await refusalOf(vote(voters.Ana!, round, voters.Caio!.id))).toBe("vote_candidate");
  const after = await vote(voters.Ana!, round, voters.Bia!.id);
  expect(after.stage).toMatchObject({ kind: "round", roundId: round });
  expect((after.stage as { votedAt: string | null }).votedAt).not.toBeNull();
  expect(await refusalOf(vote(voters.Ana!, round, "blank"))).toBe("vote_duplicate");
  await vote(voters.Caio!, round, "blank");
});
