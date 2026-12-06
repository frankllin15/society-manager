import { pct, plural } from "@sm/shared";
import { useParams } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { type ElectionState, electionKey, useElection } from "./layout";
import { useLiveInvalidate } from "./live";

const highlightMs = 12_000; // quanto tempo o "Eleito(a)" fica em tela cheia

// Telão para o projetor (visual do SisVoto, estilos .telao em styles.css): atualiza sozinho e reconecta se a sessão cair.
export function ScreenPage() {
  const { orgId, electionId } = useParams({ from: "/authed/telao/$orgId/$electionId" });
  const election = useElection(orgId, electionId, { live: true });
  useLiveInvalidate(`/api/orgs/${orgId}/elections/${electionId}/stream`, electionKey(orgId, electionId), 3000);
  const s = election.data;
  const elected = s?.offices.filter((o) => o.elected) ?? [];
  const done = !!s && s.offices.length > 0 && elected.length === s.offices.length;

  // Hora do servidor agora (sem polling, s.now envelhece): a do momento da busca mais o tempo passado desde então.
  const [, rerender] = useState(0);
  const serverNow = s ? new Date(s.now).getTime() + (Date.now() - election.dataUpdatedAt) : 0;
  // Redesenha quando o destaque "Eleito(a)" deve sumir.
  useEffect(() => {
    const left = elected.map((o) => new Date(o.electedAt!).getTime() + highlightMs - serverNow).filter((ms) => ms > 0);
    if (!left.length) return;
    const t = setTimeout(() => rerender((n) => n + 1), Math.min(...left) + 50);
    return () => clearTimeout(t);
  });

  return (
    <div className="telao">
      <header className="t-topo">
        <strong>{s?.election.name ?? "Eleição"}</strong>
        {s && (
          <span>
            {s.quorum.present} de {plural(s.quorum.total, "eleitor presente", "eleitores presentes")}
          </span>
        )}
      </header>
      <section className="t-palco" aria-live="polite">
        {s ? (
          <Stage s={s} now={serverNow} />
        ) : election.isError ? (
          <Message
            state="Telão desconectado"
            title="Entre com a conta da diretoria neste computador"
            text="Faça login em outra aba e volte para esta: ela reconecta sozinha."
          />
        ) : (
          <Message state="" title="Carregando…" />
        )}
      </section>
      {elected.length > 0 && !done && (
        <footer className="t-rodape">
          {elected.map((o) => (
            <div key={o.id}>
              <span>{o.name}</span>
              {o.elected!.name}
            </div>
          ))}
        </footer>
      )}
    </div>
  );
}

function Message({ state, title, text }: { state: string; title: ReactNode; text?: ReactNode }) {
  return (
    <div className="t-centro">
      {state && <div className="t-estado">{state}</div>}
      <h1 className="t-titulo">{title}</h1>
      {text && <p className="t-sub">{text}</p>}
    </div>
  );
}

function Progress({
  state,
  title,
  done,
  total,
  verb,
}: {
  state: string;
  title: string;
  done: number;
  total: number;
  verb: string;
}) {
  return (
    <div className="t-centro">
      <div className="t-estado">{state}</div>
      <h1 className="t-titulo">{title}</h1>
      <div className="t-hero">
        {done}
        <span> de {total}</span>
      </div>
      <div className="t-sub">{verb}</div>
      <div className="t-barra" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}>
        <div style={{ width: `${pct(done, total)}%` }} />
      </div>
    </div>
  );
}

function Stage({ s, now }: { s: ElectionState; now: number }) {
  const stage = s.stage;
  const elected = s.offices.filter((o) => o.elected);
  const waiting = s.offices.find((o) => o.state === "waiting");
  // Momento "eleito": logo após a mesa confirmar, e só enquanto nenhuma etapa nova abriu.
  const justElected =
    !stage &&
    elected
      .filter((o) => now - new Date(o.electedAt!).getTime() < highlightMs)
      .sort((a, b) => b.electedAt!.localeCompare(a.electedAt!))[0];

  if (justElected) {
    return (
      <div className="t-centro t-celebra" role="status">
        <div className="t-estado">Eleição confirmada</div>
        <h1 className="t-titulo t-celebra-nome">{justElected.elected!.name}</h1>
        <p className="t-celebra-cargo">{justElected.name}</p>
      </div>
    );
  }
  if (stage?.kind === "round")
    return (
      <Progress
        state={`Votação aberta · ${stage.number}º escrutínio`}
        title={stage.officeName}
        done={stage.done}
        total={s.quorum.present}
        verb="presentes já votaram"
      />
    );
  if (stage?.kind === "nomination")
    return (
      <Progress
        state="Indicações abertas"
        title={stage.officeName}
        done={stage.done}
        total={s.quorum.present}
        verb="presentes já indicaram"
      />
    );
  if (s.offices.length && elected.length === s.offices.length) {
    return (
      <div className="t-centro">
        <div className="t-estado">Eleição concluída</div>
        <h1 className="t-titulo">Diretoria eleita</h1>
        <div className="t-diretoria">
          {elected.map((o) => (
            <div key={o.id}>
              <span>{o.name}</span>
              <strong>{o.elected!.name}</strong>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // O resultado fica na tela enquanto for do cargo atual (ou do último decidido, até a próxima etapa abrir).
  const lastDecided = [...elected].sort((a, b) => b.electedAt!.localeCompare(a.electedAt!))[0];
  const office = waiting ?? lastDecided;
  const round = office?.rounds.filter((r) => r.result).at(-1);
  if (office && round?.result) {
    const r = round.result;
    const winner = office.elected?.id ?? r.elected;
    const threshold = r.threshold;
    return (
      <div>
        <div className="t-estado">
          Apurado · {round.number}º escrutínio · {plural(r.total, "voto", "votos")} · {r.blank} em branco
          {threshold && ` · maioria: ${threshold}`}
        </div>
        <h1 className="t-titulo">{office.name}</h1>
        <div className="t-lista">
          {r.lines.map((l) => (
            <div key={l.id} className={`t-linha${l.id === winner ? " t-eleito" : ""}`}>
              <div className="t-nome">
                {l.name}
                {l.id === office.elected?.id && <span className="t-tag">eleição confirmada</span>}
              </div>
              <div className="t-trilho">
                <div style={{ width: `${pct(l.votes, r.total)}%` }} />
                {threshold && <span className="t-limiar" style={{ left: `${pct(threshold, r.total)}%` }} />}
              </div>
              <div className="t-valor">
                {plural(l.votes, "voto", "votos")} <span>{pct(l.votes, r.total)}%</span>
              </div>
            </div>
          ))}
        </div>
        {!winner && (
          <p className="t-sub" style={{ marginTop: "1em" }}>
            {round.number < 3 && office.rule === "absolute"
              ? "Ninguém atingiu a maioria. Haverá novo escrutínio."
              : "Empate: a mesa vai decidir."}
          </p>
        )}
      </div>
    );
  }
  if (waiting) {
    const accepting = waiting.nominationStatus === "closed" && !waiting.rounds.length;
    return (
      <Message
        state="Aguardando a mesa"
        title={waiting.name}
        text={
          accepting
            ? "Indicações encerradas. A mesa está registrando quem aceitou concorrer."
            : "Próxima etapa em instantes."
        }
      />
    );
  }
  if (elected.length) {
    const next = s.offices.find((o) => o.state === "not_started");
    return <Message state="Aguardando a mesa" title={next ? `Próximo: ${next.name}` : "Próxima etapa"} />;
  }
  return (
    <Message
      state="Em preparação"
      title={s.election.name}
      text={
        <>
          A votação vai começar em breve. Entre com o seu código em{" "}
          <strong className="text-[var(--t-txt)]">{s.votingLink ?? `${window.location.origin}/votar`}</strong>
        </>
      }
    />
  );
}
