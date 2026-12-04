// Regras de apuração do módulo de votação (portadas do SisVoto), sem acesso a banco.
export const electionRules = ["absolute", "simple"] as const;
export type ElectionRule = (typeof electionRules)[number];
export const electionRuleLabels: Record<ElectionRule, string> = { absolute: "Maioria absoluta", simple: "Maioria simples" };

export const pct = (v: number, t: number) => (t ? Math.round((v / t) * 100) : 0);
// Votos necessários para maioria absoluta: mais da metade dos votos apurados, brancos incluídos.
export const absoluteMajority = (total: number) => Math.floor(total / 2) + 1;

export interface TallyLine {
  id: string;
  name: string;
  votes: number;
}
export interface TallyResult {
  total: number;
  blank: number;
  lines: TallyLine[];
  elected: string | null;
  /** Votos para a maioria absoluta; null quando vale a maioria simples (regra simples ou 3º Escrutínio). */
  threshold: number | null;
}

// Sem vencedor pela regra no 3º escrutínio ou na maioria simples, a mesa decide entre os candidatos.
export const boardDecides = (r: Pick<TallyResult, "elected">, rule: ElectionRule, round: number) =>
  !r.elected && (round >= 3 || rule === "simple");

// votes: id do candidato de cada voto (null = branco).
// "absolute": no 1º e 2º escrutínio vence quem tiver mais da metade dos votos apurados (brancos contam).
// No 3º escrutínio, ou com "simple", vence o mais votado se não houver empate.
export function tally(input: { votes: (string | null)[]; candidates: { id: string; name: string }[]; rule: ElectionRule; round: number }): TallyResult {
  const count = new Map(input.candidates.map((c) => [c.id, 0]));
  let blank = 0;
  for (const v of input.votes) {
    if (v == null) blank++;
    else if (count.has(v)) count.set(v, count.get(v)! + 1);
  }
  const lines = input.candidates
    .map((c) => ({ id: c.id, name: c.name, votes: count.get(c.id)! }))
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, "pt-BR"));
  const total = input.votes.length;
  const [first, second] = lines;
  const threshold = input.round >= 3 || input.rule === "simple" ? null : absoluteMajority(total);
  let elected: string | null = null;
  if (first && first.votes > 0) {
    if (threshold === null) elected = !second || first.votes > second.votes ? first.id : null;
    else elected = first.votes >= threshold ? first.id : null;
  }
  return { total, blank, lines, elected, threshold };
}

// Os dois mais votados para o 3º escrutínio; empatados no 2º lugar entram todos.
export function finalists(lines: TallyLine[]) {
  const cut = lines[1]?.votes;
  return lines.filter((l, i) => i < 2 || l.votes === cut).map((l) => l.id);
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Código do eleitor: 6 caracteres sem 0/O e 1/I, para ditar e digitar sem confusão.
export const voterCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const voterCodePattern = /^[A-HJ-NP-Z2-9]{6}$/;
export const normalizeVoterCode = (s: string) => s.replace(/\s+/g, "").toUpperCase();
export const formatVoterCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;

// Mensagem pronta para colar no WhatsApp (*negrito* e _itálico_). O código vai sem espaço para colar direto no campo.
export function voterCodesMessage(input: { election: string; link: string; voters: { name: string; code: string }[] }) {
  const lines = [...input.voters].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((v) => `• ${v.name}: *${v.code}*`);
  return [
    `*Votação — ${input.election}*`,
    `Para votar, acesse ${input.link} e digite o seu código.`,
    "",
    ...lines,
    "",
    "_Cada código é pessoal: não compartilhe com outras pessoas._",
  ].join("\n");
}

// Linha CSV com ";" (Excel em pt-BR). Campos que começam com = + - @ ganham ' na frente para o Excel não executar fórmula.
export const csvLine = (fields: unknown[]) =>
  fields
    .map((f) => {
      let s = String(f ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    })
    .join(";");

// Fase da eleição a partir do estado de cada cargo.
export type OfficeState = "done" | "running" | "waiting" | "not_started";
export function electionPhase(states: OfficeState[]): { label: string; tone: "success" | "neutral" | "warning" } {
  if (states.length && states.every((s) => s === "done")) return { label: "Concluída", tone: "success" };
  if (states.every((s) => s === "not_started")) return { label: "Em preparação", tone: "neutral" };
  return { label: "Em votação", tone: "warning" };
}
