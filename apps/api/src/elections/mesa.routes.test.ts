import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { and, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";

const f = createFixture();
let org = "";
let otherOrg = "";
let president = "";
let outsider = "";
const names = ["Ana", "Bia", "Caio", "Davi", "Eva"];

beforeAll(async () => {
  org = await f.org("Org eleição");
  otherOrg = await f.org("Outra");
  president = await f.user(org, "president");
  outsider = await f.user(otherOrg, "president");
  for (const name of names) await f.person(org, name, { membership: { type: "active", since: "2020-01-01" } });
  await f.person(org, "Cooperador", { membership: { type: "cooperating", since: "2020-01-01" } });
  // Arrolado depois da data de referência: só entra se a data mudar.
  await f.person(org, "Novato", { membership: { type: "active", since: "2026-06-01" } });
});
afterAll(() => f.cleanup());

type State = {
  stage: { kind: string; roundId?: string; done: number; missing: string[] } | null;
  offices: {
    id: string;
    name: string;
    state: string;
    elected: { name: string } | null;
    electedNote: string | null;
    rounds: {
      id: string;
      number: number;
      open: boolean;
      voted: number;
      result: { total: number; elected: string | null } | null;
    }[];
  }[];
  quorum: { total: number; present: number };
};
type Voters = {
  voters: { id: string; name: string; code: string; participated: boolean }[];
  others: { fullName: string; active: boolean }[];
};

const base = (o = org) => `/api/orgs/${o}/elections`;
const post = (path: string, body?: unknown, user = president) =>
  f.request(path, user, { method: "POST", body: body ?? {} });
const state = async (id: string) => (await (await f.request(`${base()}/${id}`, president)).json()) as State;
const voters = async (id: string) => (await (await f.request(`${base()}/${id}/voters`, president)).json()) as Voters;
let ipCounter = 0;
const voter = (code: string, path = "", body?: unknown, ip = `10.0.0.${++ipCounter % 250}`) =>
  f.request(`/api/public/voting${path}`, undefined, {
    method: body ? "POST" : "GET",
    body,
    headers: { "x-voter-code": code, "x-forwarded-for": ip },
  });
const enter = (code: string, ip = "10.1.0.1") =>
  f.request("/api/public/voting/entrar", undefined, {
    method: "POST",
    body: { code },
    headers: { "x-forwarded-for": ip },
  });

async function newElection(name = "Eleição") {
  const res = await post(base(), { name, referenceDate: "2026-01-31" });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

test("creating an election snapshots active members on the reference date and the board offices", async () => {
  const id = await newElection();
  const v = await voters(id);
  expect(v.voters.map((x) => x.name)).toEqual(names);
  expect(v.voters.every((x) => /^[A-HJ-NP-Z2-9]{6}$/.test(x.code))).toBe(true);
  expect(v.others.find((p) => p.fullName === "Cooperador")?.active).toBe(false);
  const s = await state(id);
  expect(s.offices.map((o) => o.name)).toEqual([
    "Presidente",
    "Vice-presidente",
    "1º Secretário",
    "2º Secretário",
    "Tesoureiro",
  ]);

  // Mudar a data antes de começar reaplica a lista: o Novato entra.
  const patch = await f.request(`${base()}/${id}`, president, {
    method: "PATCH",
    body: { referenceDate: "2026-07-01" },
  });
  expect(((await patch.json()) as { added: number }).added).toBe(1);
});

test("another society cannot see or change the election", async () => {
  const id = await newElection();
  expect((await f.request(`${base()}/${id}`, outsider)).status).toBe(403);
  expect((await f.request(`${base(otherOrg)}/${id}`, outsider)).status).toBe(404);
  expect((await post(`${base(otherOrg)}/${id}/sync`, {}, outsider)).status).toBe(404);
});

test("full flow: nominations, acceptance, absolute majority not reached, 3rd round between finalists", async () => {
  const id = await newElection("Fluxo");
  const v = (await voters(id)).voters;
  const code = new Map(v.map((x) => [x.name, x.code]));
  const idOf = new Map(v.map((x) => [x.name, x.id]));
  const office = (await state(id)).offices[0]!;

  // Ausente não indica nem vota; entrar com o código credencia.
  expect((await voter(code.get("Ana")!)).status).toBe(200);
  expect((await post(`${base()}/${id}/offices/${office.id}/nominations/open`)).status).toBe(200);
  expect(
    (await voter(code.get("Ana")!, "/indicar", { officeId: office.id, nominees: [idOf.get("Bia")!] })).status,
  ).toBe(409);
  for (const n of names) expect((await enter(code.get(n)!)).status).toBe(200);

  // Uma etapa aberta por vez: com indicações abertas, abrir escrutínio é recusado com o texto para a mesa.
  const blocked = await post(`${base()}/${id}/offices/${office.id}/rounds`);
  expect(blocked.status).toBe(409);
  expect(((await blocked.json()) as { message: string }).message).toBe("Há indicações abertas nesta eleição");

  for (const n of ["Ana", "Bia", "Caio"]) {
    const res = await voter(code.get(n)!, "/indicar", {
      officeId: office.id,
      nominees: [idOf.get("Bia")!, idOf.get("Caio")!, idOf.get("Davi")!],
    });
    expect(res.status).toBe(200);
  }
  // Mais nomes que o limite (3) e indicação repetida são recusados.
  expect(
    (
      (await (
        await voter(code.get("Davi")!, "/indicar", { officeId: office.id, nominees: v.slice(0, 4).map((x) => x.id) })
      ).json()) as { error: string }
    ).error,
  ).toBe("vote_limit");
  expect(
    (
      (await (
        await voter(code.get("Ana")!, "/indicar", { officeId: office.id, nominees: [idOf.get("Eva")!] })
      ).json()) as { error: string }
    ).error,
  ).toBe("vote_duplicate");

  expect((await post(`${base()}/${id}/offices/${office.id}/nominations/close`)).status).toBe(200);
  for (const n of ["Bia", "Caio", "Davi"]) {
    expect(
      (
        await f.request(`${base()}/${id}/offices/${office.id}/candidacies/${idOf.get(n)}`, president, {
          method: "PUT",
          body: { status: "accepted" },
        })
      ).status,
    ).toBe(200);
  }

  async function runRound(choices: Record<string, string | null>) {
    expect((await post(`${base()}/${id}/offices/${office.id}/rounds`)).status).toBe(200);
    const s = await state(id);
    const roundId = s.stage!.roundId!;
    for (const [n, choice] of Object.entries(choices)) {
      expect(
        (await voter(code.get(n)!, "/votar", { roundId, option: choice ? idOf.get(choice)! : "blank" })).status,
      ).toBe(200);
    }
    // Escrutínio aberto: só quantos votaram, nunca a contagem.
    const open = (await state(id)).offices[0]!.rounds.at(-1)!;
    expect(open.voted).toBe(Object.keys(choices).length);
    expect(open.result).toBeNull();
    expect((await post(`${base()}/${id}/rounds/${roundId}/close`)).status).toBe(200);
    return (await state(id)).offices[0]!.rounds.at(-1)!;
  }

  // 1º: Bia 2, Caio 2, Davi 1 → ninguém com maioria absoluta (3 de 5).
  let r = await runRound({ Ana: "Bia", Bia: "Bia", Caio: "Caio", Davi: "Caio", Eva: "Davi" });
  expect(r.result).toMatchObject({ total: 5, elected: null });
  expect(
    (
      (await (await post(`${base()}/${id}/offices/${office.id}/elect`, { voterId: idOf.get("Bia") })).json()) as {
        message: string;
      }
    ).message,
  ).toContain("não venceu");
  // 2º: mesmo placar, com branco.
  r = await runRound({ Ana: "Bia", Bia: "Bia", Caio: "Caio", Davi: "Caio", Eva: null });
  expect(r.result?.elected).toBeNull();
  // 3º: só os finalistas (Bia e Caio), maioria simples.
  expect((await post(`${base()}/${id}/offices/${office.id}/rounds`)).status).toBe(200);
  const third = (await state(id)).offices[0]!.rounds.at(-1)!;
  expect((await voter(code.get("Ana")!, "/votar", { roundId: third.id, option: idOf.get("Davi")! })).status).toBe(409);
  for (const n of ["Ana", "Bia", "Caio"])
    await voter(code.get(n)!, "/votar", { roundId: third.id, option: idOf.get("Bia")! });
  expect((await post(`${base()}/${id}/rounds/${third.id}/close`)).status).toBe(200);
  expect((await post(`${base()}/${id}/offices/${office.id}/rounds`)).status).toBe(409);

  expect((await post(`${base()}/${id}/offices/${office.id}/elect`, { voterId: idOf.get("Bia") })).status).toBe(200);
  const done = await state(id);
  expect(done.offices[0]!.elected?.name).toBe("Bia");
  // Quem participou não sai da lista.
  expect((await f.request(`${base()}/${id}/voters/${idOf.get("Bia")}`, president, { method: "DELETE" })).status).toBe(
    409,
  );
  // Vice-presidente sem indicação: a Bia, eleita, não concorre.
  const vice = done.offices[1]!;
  await f.request(`${base()}/${id}/offices/${vice.id}`, president, {
    method: "PATCH",
    body: { name: vice.name, rule: "simple", maxNominations: 0 },
  });
  expect((await post(`${base()}/${id}/offices/${vice.id}/rounds`)).status).toBe(200);
  const cands = (await state(id)).offices[1]!.rounds[0];
  expect(cands).toBeDefined();
  const ballot = (await (await voter(code.get("Ana")!)).json()) as { stage: { candidates: { name: string }[] } };
  expect(ballot.stage.candidates.map((c) => c.name)).toEqual(["Ana", "Caio", "Davi", "Eva"]);

  // Refazer só o vice; o presidente continua eleito.
  expect((await post(`${base()}/${id}/offices/${vice.id}/reset`)).status).toBe(200);
  const after = await state(id);
  expect(after.offices[0]!.elected?.name).toBe("Bia");
  expect(after.offices[1]!.state).toBe("not_started");
  expect(after.stage).toBeNull();
});

test("a tie decided by the Mesa keeps the criterion, and the registry says the Mesa decided", async () => {
  const id = await newElection("Empate");
  const v = (await voters(id)).voters;
  for (const x of v) await enter(x.code);
  const office = (await state(id)).offices[0]!;
  await f.request(`${base()}/${id}/offices/${office.id}`, president, {
    method: "PATCH",
    body: { name: office.name, rule: "simple", maxNominations: 0 },
  });
  await post(`${base()}/${id}/offices/${office.id}/rounds`);
  const roundId = (await state(id)).stage!.roundId!;
  const [caio, davi] = [v.find((x) => x.name === "Caio")!, v.find((x) => x.name === "Davi")!];
  await voter(v[0]!.code, "/votar", { roundId, option: caio.id });
  await voter(v[1]!.code, "/votar", { roundId, option: davi.id });
  await post(`${base()}/${id}/rounds/${roundId}/close`);

  const res = await post(`${base()}/${id}/offices/${office.id}/elect`, {
    voterId: caio.id,
    note: "mais tempo de sócio",
  });
  expect(res.status).toBe(200);
  expect((await state(id)).offices[0]!.electedNote).toBe("mais tempo de sócio");
  const events = (await (await f.request(`${base()}/${id}/events`, president)).json()) as { text: string }[];
  expect(events[0]!.text).toBe(`${office.name}: a mesa decidiu por Caio (critério: mais tempo de sócio)`);
});

test("2nd-round winner who declines cannot be confirmed; 3rd round goes to the next two most voted", async () => {
  const id = await newElection("Declinou");
  const v = (await voters(id)).voters;
  for (const x of v) await enter(x.code);
  const idOf = new Map(v.map((x) => [x.name, x.id]));
  const office = (await state(id)).offices[0]!;
  await f.request(`${base()}/${id}/offices/${office.id}`, president, {
    method: "PATCH",
    body: { name: office.name, rule: "absolute", maxNominations: 0 },
  });
  async function round(choices: string[]) {
    expect((await post(`${base()}/${id}/offices/${office.id}/rounds`)).status).toBe(200);
    const roundId = (await state(id)).stage!.roundId!;
    for (const [i, n] of choices.entries()) await voter(v[i]!.code, "/votar", { roundId, option: idOf.get(n)! });
    await post(`${base()}/${id}/rounds/${roundId}/close`);
  }
  await round(["Ana", "Ana", "Bia", "Caio", "Davi"]);
  // 2º: Ana 3 (maioria), Bia 1, Caio 1 → Ana declina.
  await round(["Ana", "Ana", "Ana", "Bia", "Caio"]);
  await f.request(`${base()}/${id}/offices/${office.id}/candidacies/${idOf.get("Ana")}`, president, {
    method: "PUT",
    body: { status: "declined" },
  });
  expect(
    (
      (await (await post(`${base()}/${id}/offices/${office.id}/elect`, { voterId: idOf.get("Ana") })).json()) as {
        message: string;
      }
    ).message,
  ).toContain("declinou");
  expect((await post(`${base()}/${id}/offices/${office.id}/rounds`)).status).toBe(200);
  const ballot = (await (await voter(v[0]!.code)).json()) as { stage: { candidates: { name: string }[] } };
  expect(ballot.stage.candidates.map((c) => c.name)).toEqual(["Bia", "Caio"]);
  const third = (await state(id)).stage!.roundId!;
  for (const x of v.slice(0, 3)) await voter(x.code, "/votar", { roundId: third, option: idOf.get("Bia")! });
  await post(`${base()}/${id}/rounds/${third}/close`);
  expect((await post(`${base()}/${id}/offices/${office.id}/elect`, { voterId: idOf.get("Bia") })).status).toBe(200);
  // Próximo cargo com indicações: a eleita não aparece entre as opções.
  const vice = (await state(id)).offices[1]!;
  expect((await post(`${base()}/${id}/offices/${vice.id}/nominations/open`)).status).toBe(200);
  const nom = (await (await voter(v[0]!.code)).json()) as { stage: { options: { name: string }[] } };
  expect(nom.stage.options.map((o) => o.name)).not.toContain("Bia");
});

test("concurrent double vote and double nomination from the same voter record only one", async () => {
  const id = await newElection("Concorrência");
  const v = (await voters(id)).voters;
  for (const x of v) await enter(x.code);
  const office = (await state(id)).offices[0]!;
  await post(`${base()}/${id}/offices/${office.id}/nominations/open`);
  const [a, b] = await Promise.all([
    voter(v[0]!.code, "/indicar", { officeId: office.id, nominees: [v[1]!.id, v[2]!.id] }),
    voter(v[0]!.code, "/indicar", { officeId: office.id, nominees: [v[3]!.id, v[4]!.id] }),
  ]);
  expect([a.status, b.status].sort()).toEqual([200, 409]);
  const noms = await db
    .select()
    .from(schema.electionNominations)
    .where(eq(schema.electionNominations.officeId, office.id));
  expect(noms.length).toBe(2);

  await post(`${base()}/${id}/offices/${office.id}/nominations/close`);
  await post(`${base()}/${id}/offices/${office.id}/candidates`, { voterId: v[1]!.id });
  await post(`${base()}/${id}/offices/${office.id}/rounds`);
  const roundId = (await state(id)).stage!.roundId!;
  const votes = await Promise.all([1, 2, 3].map(() => voter(v[0]!.code, "/votar", { roundId, option: "blank" })));
  expect(votes.map((r) => r.status).sort()).toEqual([200, 409, 409]);

  // Fechar enquanto chegam votos: todo voto aceito entra na apuração (o fechamento confere votos = comparecimentos).
  const [, ...late] = await Promise.all([
    post(`${base()}/${id}/rounds/${roundId}/close`),
    ...v.slice(1).map((x) => voter(x.code, "/votar", { roundId, option: "blank" })),
  ]);
  const closed = (await state(id)).offices[0]!.rounds[0]!;
  expect(closed.result!.total).toBe(1 + late.filter((r) => r.status === 200).length);
  expect(closed.voted).toBe(closed.result!.total);
});

test("many voters behind the same IP are not blocked; wrong codes are", async () => {
  const id = await newElection("Mesmo IP");
  const v = (await voters(id)).voters;
  for (let i = 0; i < 50; i++) expect((await voter(v[i % v.length]!.code, "", undefined, "10.9.9.9")).status).toBe(200);
  const statuses: number[] = [];
  for (let i = 0; i < 32; i++) statuses.push((await enter("ZZZZZZ", "10.8.8.8")).status);
  expect(statuses.slice(0, 30).every((s) => s === 401)).toBe(true);
  expect(statuses.at(-1)).toBe(429);
  // Outro IP continua entrando.
  expect((await enter(v[0]!.code, "10.7.7.7")).status).toBe(200);
});

test("elected people go to next year's board when the role is free, with or without access", async () => {
  const id = await newElection("Diretoria");
  const v = (await voters(id)).voters;
  for (const x of v) await enter(x.code);
  const [presidentOffice, viceOffice] = (await state(id)).offices;
  async function elect(officeId: string, name: string) {
    const officeName = (await state(id)).offices.find((o) => o.id === officeId)!.name;
    await f.request(`${base()}/${id}/offices/${officeId}`, president, {
      method: "PATCH",
      body: { name: officeName, rule: "simple", maxNominations: 0 },
    });
    await post(`${base()}/${id}/offices/${officeId}/rounds`);
    const roundId = (await state(id)).stage!.roundId!;
    const target = v.find((x) => x.name === name)!;
    await voter(v[0]!.code, "/votar", { roundId, option: target.id });
    await post(`${base()}/${id}/rounds/${roundId}/close`);
    expect((await post(`${base()}/${id}/offices/${officeId}/elect`, { voterId: target.id })).status).toBe(200);
  }
  await elect(presidentOffice!.id, "Caio");
  await elect(viceOffice!.id, "Davi");

  // Caio ganha acesso; Davi não.
  const caio = await db
    .select()
    .from(schema.electionVoters)
    .where(eq(schema.electionVoters.id, v.find((x) => x.name === "Caio")!.id));
  const userId = await f.user(otherOrg, "treasurer");
  await db.update(schema.people).set({ userId }).where(eq(schema.people.id, caio[0]!.personId!));

  const year = new Date().getFullYear() + 1;
  const preview = (await (await f.request(`${base()}/${id}/board?year=${year}`, president)).json()) as {
    name: string;
    status: string;
  }[];
  expect(preview.map((p) => [p.name, p.status])).toEqual([
    ["Caio", "ok"],
    ["Davi", "ok"],
  ]);
  const res = await post(`${base()}/${id}/board`, { year });
  expect(((await res.json()) as { added: number }).added).toBe(2);
  const again = (await (await f.request(`${base()}/${id}/board?year=${year}`, president)).json()) as {
    status: string;
  }[];
  expect(again[0]!.status).toBe("already_in_board");
  // Só a diretoria de teste desta sociedade: os mandatos sem acesso (Davi) não têm userId.
  await db.delete(schema.mandates).where(and(eq(schema.mandates.organizationId, org), eq(schema.mandates.year, year)));
  await db.update(schema.people).set({ userId: null }).where(eq(schema.people.id, caio[0]!.personId!));
});

test("an election can only be deleted before voting starts; the Histórico keeps its creation and deletion", async () => {
  const id = await newElection("Excluir");
  const office = (await state(id)).offices[0]!;
  await post(`${base()}/${id}/offices/${office.id}/nominations/open`);
  expect((await f.request(`${base()}/${id}`, president, { method: "DELETE" })).status).toBe(409);
  await post(`${base()}/${id}/offices/${office.id}/reset`);
  expect((await f.request(`${base()}/${id}`, president, { method: "DELETE" })).status).toBe(200);
  const logs = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, id));
  expect(logs.map((l) => `${l.entity} ${l.action}`).sort()).toEqual(["election create", "election delete"]);
});

test("the Mesa follows the Cargo workflow: no inclusion while nominating, no Aceite while voting, inclusion with a winner pending", async () => {
  const id = await newElection("Fluxo do cargo");
  const v = (await voters(id)).voters;
  for (const x of v) await enter(x.code);
  const idOf = new Map(v.map((x) => [x.name, x.id]));
  const office = (await state(id)).offices[0]!;
  const at = `${base()}/${id}/offices/${office.id}`;
  const message = async (res: Response) => ((await res.json()) as { message: string }).message;
  await f.request(at, president, { method: "PATCH", body: { name: office.name, rule: "absolute", maxNominations: 1 } });

  expect((await post(`${at}/nominations/open`)).status).toBe(200);
  expect(await message(await post(`${at}/candidates`, { voterId: idOf.get("Ana") }))).toBe(
    "Encerre as indicações antes",
  );
  expect((await post(`${at}/nominations/close`)).status).toBe(200);
  expect((await post(`${at}/candidates`, { voterId: idOf.get("Ana") })).status).toBe(200);

  expect((await post(`${at}/rounds`)).status).toBe(200);
  const roundId = (await state(id)).stage!.roundId!;
  const aceite = await f.request(`${at}/candidacies/${idOf.get("Ana")}`, president, {
    method: "PUT",
    body: { status: "declined" },
  });
  expect(await message(aceite)).toBe("Feche o escrutínio antes");
  for (const x of v) await voter(x.code, "/votar", { roundId, option: idOf.get("Ana")! });
  await post(`${base()}/${id}/rounds/${roundId}/close`);

  // Ana venceu e ainda não foi confirmada: a Mesa pode incluir alguém para o caso de ela declinar.
  expect((await post(`${at}/candidates`, { voterId: idOf.get("Bia") })).status).toBe(200);
  const [after] = (await state(id)).offices.filter((o) => o.id === office.id);
  expect(after!.state).toBe("waiting");
});
