import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

// Recusa prevista de um pedido: quem recusa lança (throw refuse(...)), então a transação aberta é desfeita
// e a exceção já é a resposta HTTP. A rota não converte erro em status.

/** A recusa lançada; os testes dos modules conferem o code sem passar por HTTP. */
export class Refusal extends HTTPException {
  constructor(
    readonly code: string,
    status: ContentfulStatusCode,
    extra?: Record<string, unknown>,
  ) {
    super(status, { res: Response.json({ ...extra, error: code }, { status }) });
  }
}

/** Recusa com código que a tela traduz (apiError no web): corpo { error: code, ...extra }. */
export const refuse = (code: string, status: ContentfulStatusCode, extra?: Record<string, unknown>) => new Refusal(code, status, extra);

/** Recusa com texto pronto para a tela (ex.: "Feche as indicações antes"): corpo { error: "notice", message }. */
export const notice = (message: string, status: 400 | 404 | 409 = 409) => refuse("notice", status, { message });

