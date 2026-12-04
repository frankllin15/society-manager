// shortcut: limite por IP em memória (perde ao reiniciar e não vale entre instâncias); trocar por Redis se houver mais de uma API.
export function rateLimiter(max: number, windowMs: number) {
  const recent = new Map<string, number[]>();
  return {
    /** Registra uma tentativa e diz se passou do limite. */
    hit(ip: string, now = Date.now()) {
      const hits = (recent.get(ip) ?? []).filter((t) => now - t < windowMs);
      hits.push(now);
      recent.set(ip, hits);
      return hits.length > max;
    },
    /** Só consulta, sem registrar. */
    blocked(ip: string, now = Date.now()) {
      return (recent.get(ip) ?? []).filter((t) => now - t < windowMs).length >= max;
    },
  };
}

// Atrás do nginx o IP real é o último da lista X-Forwarded-For (os anteriores vêm do cliente).
export const clientIp = (forwardedFor: string | undefined) => forwardedFor?.split(",").at(-1)?.trim() ?? "local";
