import type { RefusalCode, RefusalExtra } from "@sm/shared";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

// Recusa prevista de um pedido: quem recusa lança (throw refuse(...)), então a transação aberta é desfeita
// e a exceção já é a resposta HTTP. A rota não converte erro em status.
// O código e o seu texto moram em @sm/shared (refusals.ts): só os códigos de lá são aceitos.

/** A recusa lançada; os testes dos modules conferem o code sem passar por HTTP. */
export class Refusal extends HTTPException {
  constructor(
    readonly code: RefusalCode,
    status: ContentfulStatusCode,
    extra?: object,
  ) {
    super(status, { res: Response.json({ ...extra, error: code }, { status }) });
  }
}

/** Recusa com código que a tela traduz: corpo { error: code, ...dados }. Os dados são os que o código pede. */
export const refuse = <C extends RefusalCode>(
  code: C,
  status: ContentfulStatusCode,
  ...extra: RefusalExtra<C> extends undefined ? [] : [RefusalExtra<C>]
) => new Refusal(code, status, extra[0] as object | undefined);

/** Recusa com texto pronto para a tela (ex.: "Feche as indicações antes"): corpo { error: "notice", message }. */
export const notice = (message: string, status: 400 | 404 | 409 = 409) => refuse("notice", status, { message });
