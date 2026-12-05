import { type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

const backoffMs = [1000, 2000, 5000, 10_000];
// O servidor manda um ping a cada 20 s; 45 s sem nada = conexão morta.
const silenceMs = 45_000;
// O "ready" chega em menos de 1 s quando o SSE funciona. Sem ele, o caminho segura o stream (ex.: túnel rápido da Cloudflare).
const readyTimeoutMs = 5000;
// Com o SSE mudo, só tenta de novo de vez em quando: cada stream preso ocupa uma das 200 vagas do túnel rápido.
const mutedRetryMs = 5 * 60_000;

// Espera que termina antes se a tela for fechada (sem isso o laço vivia até 5 min depois de sair).
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });

/**
 * Escuta os avisos SSE da votação e, a cada "changed", busca de novo a query (o aviso não traz dados).
 * Enquanto o stream não está confirmado (sem "ready", caiu ou o caminho não suporta SSE), busca a cada `fallbackMs`;
 * 0 pausa essa busca (ex.: celular com a cédula na tela). Mudar `fallbackMs` não reabre o stream.
 * Usa fetch em vez de EventSource porque o celular manda o código no header, nunca na URL.
 * Com uma janela aberta, a busca espera ela fechar: a lista não muda por baixo de uma confirmação.
 */
export function useLiveInvalidate(
  url: string,
  queryKey: QueryKey,
  fallbackMs: number,
  headers?: Record<string, string>,
) {
  const queryClient = useQueryClient();
  const keyId = JSON.stringify(queryKey);
  const headersId = JSON.stringify(headers ?? {});
  const fallback = useRef(fallbackMs);
  fallback.current = fallbackMs;

  useEffect(() => {
    const controller = new AbortController();
    const key = JSON.parse(keyId) as QueryKey;
    let pending = false;
    let streamOk = false;
    const refresh = () => {
      pending = !!document.querySelector("dialog[open]");
      if (!pending) void queryClient.invalidateQueries({ queryKey: key });
    };
    // "close" do <dialog> não sobe pela árvore: escuta na fase de captura.
    const onDialogClose = () => pending && refresh();
    document.addEventListener("close", onDialogClose, true);
    // Polling rápido só enquanto o SSE não estiver confirmado; relê o intervalo a cada volta (0 = pausado, confere de novo em 1 s).
    let poll: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (!streamOk && fallback.current > 0) refresh();
      poll = setTimeout(tick, fallback.current || 1000);
    };
    poll = setTimeout(tick, fallback.current || 1000);

    (async () => {
      for (let attempt = 0; !controller.signal.aborted; attempt++) {
        // Cada conexão tem o próprio abort: se a API cair e o proxy não fechar a conexão, o silêncio derruba e reconecta.
        const conn = new AbortController();
        const drop = () => conn.abort();
        controller.signal.addEventListener("abort", drop);
        let watchdog = setTimeout(drop, silenceMs);
        let muted = false;
        let readyTimer: ReturnType<typeof setTimeout> | undefined;
        try {
          const res = await fetch(url, {
            headers: JSON.parse(headersId) as Record<string, string>,
            signal: conn.signal,
          });
          // 4xx (sessão caída, código inválido): a query normal mostra o erro; tenta de novo devagar,
          // para o telão voltar sozinho depois do login sem gastar o limite de códigos errados.
          if (res.status >= 400 && res.status < 500) {
            await sleep(30_000, controller.signal);
            continue;
          }
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          // O prazo do "ready" conta só depois dos cabeçalhos: DNS, TLS e API reiniciando não desligam o SSE à toa.
          readyTimer = setTimeout(() => {
            muted = true;
            drop();
          }, readyTimeoutMs);
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buf = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            clearTimeout(watchdog);
            watchdog = setTimeout(drop, silenceMs);
            buf += value;
            let end: number;
            // biome-ignore lint/suspicious/noAssignInExpressions: lê cada evento completo do buffer.
            while ((end = buf.indexOf("\n\n")) >= 0) {
              const event = /^event: (\w+)$/m.exec(buf.slice(0, end))?.[1];
              buf = buf.slice(end + 2);
              if (event === "changed") refresh();
              if (event === "ready") {
                clearTimeout(readyTimer);
                streamOk = true;
                // Conectou ou reconectou: algo pode ter mudado entre a última busca e agora, então busca uma vez.
                refresh();
                attempt = 0;
              }
            }
          }
        } catch {
          if (controller.signal.aborted) return;
        } finally {
          streamOk = false;
          clearTimeout(watchdog);
          clearTimeout(readyTimer);
          controller.signal.removeEventListener("abort", drop);
        }
        await sleep(muted ? mutedRetryMs : backoffMs[Math.min(attempt, backoffMs.length - 1)]!, controller.signal);
      }
    })();

    return () => {
      controller.abort();
      clearTimeout(poll);
      document.removeEventListener("close", onDialogClose, true);
    };
  }, [url, keyId, headersId, queryClient]);
}
