// Tempo real da votação: o banco avisa (NOTIFY election '<id>:<tipo>') e cada conexão SSE aberta recebe "changed".
// O aviso não leva dados: a tela busca de novo pelos GETs de sempre, que conferem acesso e sigilo.
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { db } from "../platform/db";
import type { LiveKind } from "./elections";

const throttleMs = 500; // rajada de votos vira no máximo um aviso a cada meio segundo por conexão
const heartbeatMs = 20_000; // abaixo do idleTimeout do Bun (60 s) e dos ~100 s do túnel da Cloudflare

interface Listener {
  kinds: ReadonlySet<LiveKind>;
  send: () => void;
  timer?: ReturnType<typeof setTimeout>;
  last: number;
}

// shortcut: ouvintes em memória por processo; basta porque cada processo da API faz o próprio LISTEN.
const listeners = new Map<string, Set<Listener>>();
let listening: Promise<{ unlisten: () => Promise<void> }> | null = null;

/** Entrega um aviso aos ouvintes daquela eleição. Exportado para os testes do hub. */
export function deliver(payload: string, now = Date.now()) {
  const [electionId = "", kind] = payload.split(":");
  for (const l of listeners.get(electionId) ?? []) {
    if (!l.kinds.has(kind as LiveKind) || l.timer) continue;
    l.timer = setTimeout(
      () => {
        l.timer = undefined;
        l.last = Date.now();
        l.send();
      },
      Math.max(0, l.last + throttleMs - now),
    );
  }
}

/** Uma conexão LISTEN por processo, aberta na primeira assinatura. O postgres reconecta sozinho depois de aberta. */
export function startListening() {
  let reconnect = false;
  // onlisten roda ao abrir e a cada reconexão: avisos enviados enquanto a conexão caiu se perderam, então todas as telas buscam de novo.
  const onListen = () => {
    if (reconnect) for (const electionId of listeners.keys()) deliver(`${electionId}:stage`);
    reconnect = true;
  };
  listening ??= db.$client
    .listen("election", (payload) => deliver(payload), onListen)
    .catch((err) => {
      listening = null; // tenta de novo na próxima assinatura
      throw err;
    });
  return listening;
}

export async function stopListening() {
  const current = listening;
  listening = null;
  await (await current)?.unlisten();
}

export function subscribe(electionId: string, kinds: LiveKind[], send: () => void) {
  void startListening().catch((err) => console.error("[live] LISTEN falhou:", err));
  const l: Listener = { kinds: new Set(kinds), send, last: 0 };
  const set = listeners.get(electionId) ?? new Set();
  set.add(l);
  listeners.set(electionId, set);
  // Chamado duas vezes por conexão (desconexão e fim do laço do heartbeat): a segunda não pode apagar
  // o conjunto que uma tela reconectada já criou para a mesma eleição.
  return () => {
    clearTimeout(l.timer);
    set.delete(l);
    if (!set.size && listeners.get(electionId) === set) listeners.delete(electionId);
  };
}

/** Resposta SSE: "ready" ao conectar, "changed" a cada aviso e um comentário de tempos em tempos para a conexão não cair. */
export function electionStream(c: Context, electionId: string, kinds: LiveKind[]) {
  // Sem isso o nginx segura os eventos no buffer.
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async (stream) => {
    // O Hono já ignora erro de escrita em conexão fechada.
    const unsubscribe = subscribe(electionId, kinds, () => void stream.writeSSE({ event: "changed", data: "" }));
    stream.onAbort(unsubscribe);
    try {
      await startListening();
      await stream.writeSSE({ event: "ready", data: "" });
      while (!stream.aborted && !stream.closed) {
        await stream.sleep(heartbeatMs);
        await stream.write(": ping\n\n");
      }
    } finally {
      unsubscribe();
    }
  });
}
