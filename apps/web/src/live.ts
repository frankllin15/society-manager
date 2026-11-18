import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";

const backoffMs = [1000, 2000, 5000, 10_000];
// O servidor manda um ping a cada 20 s; 45 s sem nada = conexão morta.
const silenceMs = 45_000;

/**
 * Escuta os avisos SSE da votação e, a cada "changed", busca de novo a query (o aviso não traz dados).
 * Usa fetch em vez de EventSource porque o celular manda o código no header, nunca na URL.
 * Com uma janela aberta, o aviso espera ela fechar: a lista não muda por baixo de uma confirmação.
 */
export function useLiveInvalidate(url: string, queryKey: QueryKey, headers?: Record<string, string>) {
  const queryClient = useQueryClient();
  const keyId = JSON.stringify(queryKey);
  const headersId = JSON.stringify(headers ?? {});

  useEffect(() => {
    const controller = new AbortController();
    const key = JSON.parse(keyId) as QueryKey;
    let pending = false;
    const refresh = () => {
      pending = !!document.querySelector("dialog[open]");
      if (!pending) void queryClient.invalidateQueries({ queryKey: key });
    };
    // "close" do <dialog> não sobe pela árvore: escuta na fase de captura.
    const onDialogClose = () => pending && refresh();
    document.addEventListener("close", onDialogClose, true);

    (async () => {
      for (let attempt = 0; !controller.signal.aborted; attempt++) {
        // Cada conexão tem o próprio abort: se a API cair e o proxy não fechar a conexão, o silêncio derruba e reconecta.
        const conn = new AbortController();
        const drop = () => conn.abort();
        controller.signal.addEventListener("abort", drop);
        let watchdog = setTimeout(drop, silenceMs);
        try {
          const res = await fetch(url, { headers: JSON.parse(headersId) as Record<string, string>, signal: conn.signal });
          // 4xx (sessão caída, código inválido): a query normal mostra o erro; tenta de novo devagar,
          // para o telão voltar sozinho depois do login sem gastar o limite de códigos errados.
          if (res.status >= 400 && res.status < 500) {
            await new Promise((r) => setTimeout(r, 30_000));
            continue;
          }
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buf = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            clearTimeout(watchdog);
            watchdog = setTimeout(drop, silenceMs);
            buf += value;
            let end: number;
            while ((end = buf.indexOf("\n\n")) >= 0) {
              const event = /^event: (\w+)$/m.exec(buf.slice(0, end))?.[1];
              buf = buf.slice(end + 2);
              if (event === "changed") refresh();
              if (event === "ready") {
                // Conectou ou reconectou: algo pode ter mudado entre a última busca e agora, então busca uma vez.
                refresh();
                attempt = 0;
              }
            }
          }
        } catch {
          if (controller.signal.aborted) return;
        } finally {
          clearTimeout(watchdog);
          controller.signal.removeEventListener("abort", drop);
        }
        await new Promise((r) => setTimeout(r, backoffMs[Math.min(attempt, backoffMs.length - 1)]));
      }
    })();

    return () => {
      controller.abort();
      document.removeEventListener("close", onDialogClose, true);
    };
  }, [url, keyId, headersId, queryClient]);
}
