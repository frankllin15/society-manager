import { afterAll, beforeAll, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { db } from "../platform/db";
import { createFixture } from "../platform/test-fixture";
import { notifyElection } from "./elections";
import { deliver, startListening, stopListening, subscribe } from "./live";

const f = createFixture();
let org = "";
let otherOrg = "";
let president = "";
let outsider = "";
let electionId = "";
let codes: string[] = [];
let voterIds: string[] = [];

beforeAll(async () => {
  org = await f.org("Org ao vivo");
  otherOrg = await f.org("Outra ao vivo");
  president = await f.user(org, "president");
  outsider = await f.user(otherOrg, "president");
  for (const name of ["Ana", "Bia", "Caio"])
    await f.person(org, name, { membership: { type: "active", since: "2020-01-01" } });
  const res = await f.request(`/api/orgs/${org}/elections`, president, {
    method: "POST",
    body: { name: "Ao vivo", referenceDate: "2026-01-31" },
  });
  electionId = ((await res.json()) as { id: string }).id;
  const v = (await (await f.request(`/api/orgs/${org}/elections/${electionId}/voters`, president)).json()) as {
    voters: { id: string; code: string }[];
  };
  codes = v.voters.map((x) => x.code);
  voterIds = v.voters.map((x) => x.id);
  for (const code of codes)
    await f.request("/api/public/voting/entrar", undefined, {
      method: "POST",
      body: { code },
      headers: { "x-forwarded-for": "10.5.0.1" },
    });
});
afterAll(async () => {
  await stopListening();
  await f.cleanup();
});

/** Lê um stream SSE e espera por um evento, sem perder o que já chegou. */
function sse(res: Response) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let pending: ReturnType<typeof reader.read> | null = null;
  return {
    async until(event: string, ms = 2000) {
      const end = Date.now() + ms;
      for (;;) {
        const i = buf.indexOf(`event: ${event}\n`);
        if (i >= 0) {
          buf = buf.slice(i + 1);
          return true;
        }
        const left = end - Date.now();
        if (left <= 0) return false;
        pending ??= reader.read();
        const chunk = await Promise.race([pending, Bun.sleep(left).then(() => null)]);
        if (!chunk) return false;
        pending = null;
        if (chunk.done) return false;
        buf += chunk.value;
      }
    },
    close: () => reader.cancel(),
  };
}

test("hub filters by kind, coalesces a burst and stops after unsubscribe", async () => {
  const id = crypto.randomUUID();
  let progress = 0;
  let stage = 0;
  const offProgress = subscribe(id, ["stage", "progress"], () => progress++);
  const offStage = subscribe(id, ["stage"], () => stage++);
  for (let i = 0; i < 10; i++) deliver(`${id}:progress`);
  await Bun.sleep(50);
  expect([progress, stage]).toEqual([1, 0]);
  deliver(`${id}:stage`);
  await Bun.sleep(600); // dentro da janela de 500 ms: espera o envio agrupado
  expect([progress, stage]).toEqual([2, 1]);
  offProgress();
  offStage();
  deliver(`${id}:stage`);
  await Bun.sleep(50);
  expect([progress, stage]).toEqual([2, 1]);
});

test("a second unsubscribe from a closed screen does not drop a screen that reconnected", async () => {
  const id = crypto.randomUUID();
  let got = 0;
  const offOld = subscribe(id, ["stage"], () => {});
  offOld(); // navegador desconectou
  const offNew = subscribe(id, ["stage"], () => got++); // a tela recarregou
  offOld(); // fim do laço de heartbeat da conexão antiga
  deliver(`${id}:stage`);
  await Bun.sleep(50);
  expect(got).toBe(1);
  offNew();
});

test("NOTIFY reaches listeners only after commit", async () => {
  const id = crypto.randomUUID();
  let got = 0;
  const off = subscribe(id, ["stage"], () => got++);
  await startListening();
  await db
    .transaction(async (tx) => {
      await notifyElection(tx, id, "stage");
      tx.rollback();
    })
    .catch(() => {});
  await Bun.sleep(300);
  expect(got).toBe(0);
  await db.transaction((tx) => notifyElection(tx, id, "stage"));
  await Bun.sleep(300);
  expect(got).toBe(1);
  off();
});

test("after the LISTEN connection drops and reconnects, every subscribed election is told to refetch", async () => {
  // Só a conexão de escuta deste processo: outros servidores locais usam o mesmo banco.
  const listenPids = async () =>
    new Set(
      (await db.execute<{ pid: number }>(sql`select pid from pg_stat_activity where query ilike 'listen %'`)).map(
        (r) => r.pid,
      ),
    );
  await stopListening();
  const before = await listenPids();
  const id = crypto.randomUUID();
  let got = 0;
  const off = subscribe(id, ["stage"], () => got++);
  await startListening();
  const mine = [...(await listenPids())].filter((pid) => !before.has(pid));
  expect(mine.length).toBe(1);

  await db.execute(sql`select pg_terminate_backend(${mine[0]!})`);
  for (let i = 0; i < 50 && !got; i++) await Bun.sleep(100);
  expect(got).toBe(1);
  off();
});

test("deleting an election tells the phones, so they leave the waiting screen", async () => {
  const res = await f.request(`/api/orgs/${org}/elections`, president, {
    method: "POST",
    body: { name: "Excluir ao vivo", referenceDate: "2026-01-31" },
  });
  const id = ((await res.json()) as { id: string }).id;
  const v = (await (await f.request(`/api/orgs/${org}/elections/${id}/voters`, president)).json()) as {
    voters: { code: string }[];
  };
  const phone = sse(
    await f.request("/api/public/voting/stream", undefined, {
      headers: { "x-voter-code": v.voters[0]!.code, "x-forwarded-for": "10.5.0.5" },
    }),
  );
  expect(await phone.until("ready")).toBe(true);
  expect((await f.request(`/api/orgs/${org}/elections/${id}`, president, { method: "DELETE" })).status).toBe(200);
  expect(await phone.until("changed")).toBe(true);
  await phone.close();
});

test("streams check access", async () => {
  expect((await f.request(`/api/orgs/${org}/elections/${electionId}/stream`, outsider)).status).toBe(403);
  expect((await f.request(`/api/orgs/${otherOrg}/elections/${electionId}/stream`, outsider)).status).toBe(404);
  expect(
    (
      await f.request("/api/public/voting/stream", undefined, {
        headers: { "x-voter-code": "ZZZZZZ", "x-forwarded-for": "10.5.0.2" },
      })
    ).status,
  ).toBe(401);
});

test("board hears every vote; voters hear only stage changes", async () => {
  const s = (await (await f.request(`/api/orgs/${org}/elections/${electionId}`, president)).json()) as {
    offices: { id: string; name: string }[];
  };
  const office = s.offices[0]!;
  await f.request(`/api/orgs/${org}/elections/${electionId}/offices/${office.id}`, president, {
    method: "PATCH",
    body: { name: office.name, rule: "simple", maxNominations: 0 },
  });

  const board = sse(await f.request(`/api/orgs/${org}/elections/${electionId}/stream`, president));
  const phone = sse(
    await f.request("/api/public/voting/stream", undefined, {
      headers: { "x-voter-code": codes[1]!, "x-forwarded-for": "10.5.0.3" },
    }),
  );
  expect(await board.until("ready")).toBe(true);
  expect(await phone.until("ready")).toBe(true);

  await f.request(`/api/orgs/${org}/elections/${electionId}/offices/${office.id}/rounds`, president, {
    method: "POST",
    body: {},
  });
  expect(await board.until("changed")).toBe(true);
  expect(await phone.until("changed")).toBe(true);

  const state = (await (await f.request(`/api/orgs/${org}/elections/${electionId}`, president)).json()) as {
    stage: { roundId: string };
  };
  await Bun.sleep(600);
  const vote = await f.request("/api/public/voting/votar", undefined, {
    method: "POST",
    body: { roundId: state.stage.roundId, option: voterIds[0] },
    headers: { "x-voter-code": codes[0]!, "x-forwarded-for": "10.5.0.4" },
  });
  expect(vote.status).toBe(200);
  expect(await board.until("changed")).toBe(true);
  expect(await phone.until("changed", 800)).toBe(false);

  // Escrita que o celular não mostra (cargo novo): só a mesa é avisada.
  await f.request(`/api/orgs/${org}/elections/${electionId}/offices`, president, {
    method: "POST",
    body: { name: "Conselheiro", rule: "simple", maxNominations: 0 },
  });
  expect(await board.until("changed")).toBe(true);
  expect(await phone.until("changed", 800)).toBe(false);

  await board.close();
  await phone.close();
});
