import type { AppType } from "@sm/api";
import { refusalMessage } from "@sm/shared";
import { hc } from "hono/client";

export const api = hc<AppType>("/").api;

/** Qualquer resposta da API; dá nome ao tipo quando a chamada escolhe entre duas rotas. */
export type Reply = { ok: boolean; json(): Promise<unknown> };

/** Resposta da API já conferida: recusa vira Error com a mensagem da tela (apiError); sucesso devolve o JSON tipado. */
export async function ok<R extends Reply>(
  reply: Promise<R>,
): Promise<Awaited<ReturnType<Exclude<R, { ok: false }>["json"]>>> {
  const res = await reply;
  if (!res.ok) throw await apiError(res as unknown as Response);
  return res.json() as never;
}

/** A recusa da API como Error com o texto da tela (@sm/shared refusals) e o código em `code`.
 *  fallback: o texto quando a resposta não é uma recusa conhecida (ex.: entrada inválida). */
export async function apiError(
  res: Response,
  fallback = "Não foi possível concluir. Confira os dados e tente novamente.",
): Promise<Error & { code?: string; status: number }> {
  const body: unknown = await res.json().catch(() => ({}));
  const code = (body as { error?: unknown } | null)?.error;
  return Object.assign(new Error(refusalMessage(body) ?? fallback), {
    code: typeof code === "string" ? code : undefined,
    status: res.status,
  });
}

/** Erro ao abrir um registro pelo endereço: id inválido (400) ou inexistente (404) vira "não encontrado". */
export const loadError = (error: Error, notFound: string) =>
  [400, 404].includes((error as { status?: number }).status ?? 0) ? notFound : error.message;
