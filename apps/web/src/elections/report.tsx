import { formatDate, pct, plural, today } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { Printer } from "lucide-react";
import { useState } from "react";
import { api, ok } from "../app/api";
import { Loading } from "../components/Loading";
import { electionKey, useElection } from "./layout";

const kindLabels = { voting: "Votação", registry: "Cadastro", check_in: "Credenciamento" } as const;
type Kind = keyof typeof kindLabels;
const dateTime = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });

function useEvents(orgId: string, electionId: string) {
  return useQuery({
    queryKey: [...electionKey(orgId, electionId), "events"],
    queryFn: async () => {
      return ok(api.orgs[":orgId"].elections[":id"].events.$get({ param: { orgId, id: electionId } }));
    },
  });
}

// Registro de tudo o que a mesa e os eleitores fizeram. Nunca mostra em quem cada um votou.
export function ElectionEventsPage() {
  const { orgId, electionId } = useParams({ from: "/authed/sociedades/$orgId/eleicoes/$electionId/registro" });
  const events = useEvents(orgId, electionId);
  const [kind, setKind] = useState<Kind | "">("");
  if (events.isPending) return <Loading />;
  if (events.isError)
    return (
      <p role="alert" className="alert alert-error alert-soft">
        {events.error.message}
      </p>
    );
  const shown = events.data.filter((e) => !kind || e.kind === kind);
  return (
    <section className="grid gap-3">
      <label className="flex max-w-xs flex-col gap-1">
        Mostrar
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind | "")}>
          <option value="">Tudo</option>
          {(Object.keys(kindLabels) as Kind[]).map((k) => (
            <option key={k} value={k}>
              {kindLabels[k]}
            </option>
          ))}
        </select>
      </label>
      <ol className="grid gap-2">
        {shown.map((e) => (
          <li key={e.id} className="rounded-box border border-base-300 bg-base-100 p-3">
            <p className="text-sm text-base-content/70">
              {dateTime(e.at)} · {kindLabels[e.kind]} · {e.by ?? "pelo próprio eleitor"}
            </p>
            <p>{e.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

// Documento de apoio para imprimir ou salvar em PDF. Não substitui a ata oficial.
export function ElectionReportPage() {
  const { orgId, electionId } = useParams({ from: "/authed/sociedades/$orgId/eleicoes/$electionId/relatorio" });
  const election = useElection(orgId, electionId);
  const events = useEvents(orgId, electionId);
  const voters = useQuery({
    queryKey: [...electionKey(orgId, electionId), "voters"],
    queryFn: async () => {
      return ok(api.orgs[":orgId"].elections[":id"].voters.$get({ param: { orgId, id: electionId } }));
    },
  });
  const [place, setPlace] = useState("");
  const [date, setDate] = useState(today);
  const [annex, setAnnex] = useState(false);

  if (election.isPending || voters.isPending) return <Loading />;
  if (election.isError || voters.isError)
    return (
      <p role="alert" className="alert alert-error alert-soft">
        {(election.error ?? voters.error)?.message}
      </p>
    );
  const s = election.data;
  const list = voters.data.voters;
  const present = list.filter((v) => v.present);

  return (
    <article className="grid gap-6 print:text-sm">
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="grid gap-1">
          Local
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Ex.: Templo da IPB" />
        </label>
        <label className="grid gap-1">
          Data
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 font-normal">
          <input type="checkbox" checked={annex} onChange={(e) => setAnnex(e.target.checked)} /> Anexar o registro
        </label>
        <button type="button" className="btn-primary" onClick={() => window.print()}>
          <Printer aria-hidden className="size-4" /> Imprimir
        </button>
      </div>

      <header>
        <h1 className="mb-1">{s.election.name}</h1>
        <p>{[place, date && formatDate(date)].filter(Boolean).join(" · ")}</p>
        <p className="text-sm text-base-content/70">
          Documento de apoio gerado pelo sistema. Não substitui a ata oficial.
        </p>
      </header>

      <section>
        <h2>Diretoria eleita</h2>
        <table className="table table-sm">
          <tbody>
            {s.offices.map((o) => (
              <tr key={o.id}>
                <th scope="row">{o.name}</th>
                <td>{o.elected?.name ?? "não preenchido"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {s.offices.map((o) => {
        const final = o.rounds.at(-1)?.result;
        const votes = o.elected && final ? final.lines.find((l) => l.id === o.elected!.id)?.votes : undefined;
        // Sem vencedor pela regra no último escrutínio, quem escolheu foi a Mesa: o documento diz isso.
        const byMesa = !!o.elected && !!final && final.elected !== o.elected.id;
        return (
          <section key={o.id} className="break-inside-avoid">
            <h2>{o.name}</h2>
            {o.elected && final && votes !== undefined && !byMesa && (
              <p>
                Eleição de <strong>{o.elected.name}</strong>, com {plural(votes, "voto", "votos")} (
                {pct(votes, final.total)}%).
              </p>
            )}
            {o.elected && o.rounds.length === 0 && (
              <p>
                Eleição de <strong>{o.elected.name}</strong> por aclamação, sem escrutínio: foi o único candidato que
                aceitou a indicação.
              </p>
            )}
            {o.elected && byMesa && (
              <p>
                Eleição de <strong>{o.elected.name}</strong> por decisão da mesa, depois de{" "}
                {plural(o.rounds.length, "escrutínio", "escrutínios")} sem vencedor pela regra.
                {o.electedNote ? ` Critério: ${o.electedNote}.` : " Critério não registrado."}
              </p>
            )}
            {o.maxNominations > 0 && o.candidacies.length > 0 && (
              <table className="table table-sm">
                <caption className="text-left">Indicações</caption>
                <tbody>
                  {o.candidacies.map((k) => (
                    <tr key={k.voterId}>
                      <td>{k.name}</td>
                      <td className="tabular-nums">
                        {k.nominations ? plural(k.nominations, "indicação", "indicações") : "incluído pela mesa"}
                      </td>
                      <td>{{ pending: "sem resposta", accepted: "aceitou", declined: "declinou" }[k.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {o.rounds
              .filter((r) => r.result)
              .map((r) => {
                const res = r.result!;
                const majority = res.threshold;
                return (
                  <table key={r.id} className="table table-sm">
                    <caption className="text-left">
                      {r.number}º escrutínio · {plural(res.total, "voto", "votos")} ·{" "}
                      {plural(res.blank, "branco", "brancos")}
                      {majority
                        ? ` · maioria absoluta: ${majority} (${res.elected ? "atingida" : "não atingida"})`
                        : ` · ${res.elected ? "vencedor definido" : "sem vencedor pela regra"}`}
                    </caption>
                    <tbody>
                      {res.lines.map((l) => (
                        <tr key={l.id}>
                          <td>{l.name}</td>
                          <td className="text-right tabular-nums">{l.votes}</td>
                          <td className="text-right tabular-nums">{pct(l.votes, res.total)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })}
            {!o.rounds.length && <p className="text-base-content/70">Sem escrutínios.</p>}
          </section>
        );
      })}

      <section className="break-inside-avoid">
        <h2>Eleitores</h2>
        <p>
          {plural(list.length, "eleitor", "eleitores")} na lista, {plural(present.length, "presente", "presentes")}.
        </p>
        <p className="text-sm">Presentes: {present.map((v) => v.name).join(", ") || "nenhum"}.</p>
      </section>

      {annex && events.data && (
        <section>
          <h2>Anexo: registro</h2>
          <ol className="text-sm">
            {[...events.data].reverse().map((e) => (
              <li key={e.id}>
                {dateTime(e.at)} — {e.text}
              </li>
            ))}
          </ol>
        </section>
      )}

      <footer className="text-sm text-base-content/70">Gerado em {dateTime(s.now)}.</footer>
    </article>
  );
}
