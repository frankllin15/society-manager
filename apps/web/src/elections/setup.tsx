import {
  csvLine,
  type ElectedRole,
  electedRoles,
  electionRuleLabels,
  feeEngagementLabels,
  formatVoterCode,
  roleLabels,
  voterCodesMessage,
} from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Download, Link2, MessageCircle, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api, ok } from "../app/api";
import { useAction } from "../app/use-action";
import { useFeedback } from "../components/Feedback";
import { Field } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { Loading } from "../components/Loading";
import {
  type ElectionOffice,
  electionKey,
  isLocalLink,
  live,
  personalVotingLink,
  useElection,
  votingLink,
} from "./layout";

type OfficeDraft = {
  id?: string;
  name: string;
  position: number;
  rule: "absolute" | "simple";
  maxNominations: number;
  mandateRole: ElectedRole | "";
};

export function ElectionSetupPage() {
  const { orgId, electionId } = useParams({ from: "/authed/sociedades/$orgId/eleicoes/$electionId/cadastro" });
  const election = useElection(orgId, electionId);
  const act = useAction();
  const { confirm, toast } = useFeedback();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [onlyAbsent, setOnlyAbsent] = useState(false);
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<{ name: string; code: string } | null>(null);
  const [office, setOffice] = useState<OfficeDraft | null>(null);
  const [settings, setSettings] = useState<{ name: string; referenceDate: string } | null>(null);

  const voters = useQuery({
    queryKey: [...electionKey(orgId, electionId), "voters"],
    // Ao vivo: quem entra com o código aparece como presente sem recarregar.
    refetchInterval: live,
    queryFn: async () => {
      return ok(api.orgs[":orgId"].elections[":id"].voters.$get({ param: { orgId, id: electionId } }));
    },
  });

  if (election.isPending || voters.isPending) return <Loading />;
  if (election.isError || voters.isError)
    return (
      <p role="alert" className="alert alert-error alert-soft">
        {(election.error ?? voters.error)?.message}
      </p>
    );
  const s = election.data;
  const { voters: list, others } = voters.data;
  const started = s.offices.some((o) => o.started);
  const link = votingLink(s);
  const param = { orgId, id: electionId };
  const term = search.trim().toLowerCase().replace(/\s+/g, "");
  const shownVoters = list.filter(
    (v) =>
      (!onlyAbsent || !v.present) &&
      (!term || v.name.toLowerCase().replace(/\s+/g, "").includes(term) || v.code.toLowerCase().includes(term)),
  );

  function downloadCsv() {
    const csv =
      "﻿" +
      [csvLine(["Nome", "Código", "Link de votação"]), ...list.map((v) => csvLine([v.name, v.code, link]))].join(
        "\r\n",
      ) +
      "\r\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `codigos-${s.election.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\W+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Entrar com o código já conta como presente: quem recebe antes pode votar de casa.
  const presenceWarning =
    "Entrar com o código já marca a pessoa como presente. Entregue os códigos na assembleia: quem recebe antes pode votar de onde estiver.";
  async function copyMessage() {
    if (
      !(await confirm({
        title: "Copiar mensagem com todos os códigos",
        message: presenceWarning,
        confirmLabel: "Copiar mesmo assim",
      }))
    )
      return;
    try {
      await navigator.clipboard.writeText(voterCodesMessage({ election: s.election.name, link, voters: list }));
      toast("Mensagem copiada. Cole no WhatsApp.");
    } catch {
      toast("Não foi possível copiar a mensagem.", "error");
    }
  }
  async function copyLink(v: (typeof list)[number]) {
    const url = personalVotingLink(link, v.code);
    try {
      await navigator.clipboard.writeText(url);
      toast(`Link de ${v.name} copiado. Ele é pessoal: abre a votação com o código já preenchido.`);
    } catch {
      toast(`Não foi possível copiar. O link é ${url}`, "info");
    }
  }
  const whatsappHref = (v: (typeof list)[number]) => {
    const text = encodeURIComponent(
      `Olá, ${v.name}! Para votar na ${s.election.name}, acesse ${link} e digite o código *${v.code}*. Ele é pessoal.`,
    );
    const phone = v.phone?.replace(/\D/g, "");
    return `https://wa.me/${phone ? (phone.length <= 11 ? `55${phone}` : phone) : ""}?text=${text}`;
  };

  function saveOffice(e: FormEvent) {
    e.preventDefault();
    if (!office) return;
    const json = {
      name: office.name,
      position: office.position,
      rule: office.rule,
      maxNominations: office.maxNominations,
      mandateRole: office.mandateRole || null,
    };
    act.run(
      office.id
        ? {
            ok: "Cargo salvo",
            call: () =>
              api.orgs[":orgId"].elections[":id"].offices[":officeId"].$patch({
                param: { ...param, officeId: office.id! },
                json,
              }),
          }
        : { ok: "Cargo adicionado", call: () => api.orgs[":orgId"].elections[":id"].offices.$post({ param, json }) },
      { onSuccess: () => setOffice(null) },
    );
  }
  const editOffice = (o: ElectionOffice) =>
    setOffice({
      id: o.id,
      name: o.name,
      position: o.position,
      rule: o.rule,
      maxNominations: o.maxNominations,
      // A API só aceita cargos eleitos no cargo da eleição.
      mandateRole: (o.mandateRole as ElectedRole | null) ?? "",
    });
  const editing = office?.id ? s.offices.find((o) => o.id === office.id) : undefined;

  return (
    <div className="grid gap-8">
      <section aria-labelledby="voters-title" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="voters-title" className="m-0">
            Eleitores ({list.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {!started && (
              <button
                type="button"
                onClick={() =>
                  act.run({
                    ok: "Lista atualizada pelo cadastro",
                    call: () => api.orgs[":orgId"].elections[":id"].sync.$post({ param }),
                  })
                }
              >
                <RefreshCw aria-hidden className="size-4" /> Atualizar lista pelo cadastro
              </button>
            )}
            <button type="button" onClick={() => setAdding(true)}>
              <Plus aria-hidden className="size-4" /> Incluir pessoa
            </button>
            <button type="button" onClick={downloadCsv}>
              <Download aria-hidden className="size-4" /> Planilha de códigos
            </button>
            <button type="button" onClick={copyMessage}>
              <MessageCircle aria-hidden className="size-4" /> Mensagem do WhatsApp
            </button>
          </div>
        </div>
        <p role="note" className="alert alert-info alert-soft">
          {presenceWarning}
          {isLocalLink(link) &&
            " O link de votação é um endereço local: só abre na mesma rede. Para os celulares, use o túnel."}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field id="voter-search" label="Buscar nome ou código" className="max-w-xs grow">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 font-normal">
            <input type="checkbox" checked={onlyAbsent} onChange={(e) => setOnlyAbsent(e.target.checked)} /> Só ausentes
          </label>
        </div>
        <div className="overflow-x-auto rounded-box border border-base-300 bg-base-100">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Código</th>
                <th scope="col">Presente</th>
                <th scope="col">Pode ser votado</th>
                <th scope="col">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shownVoters.map((v) => (
                <tr key={v.id}>
                  <td>
                    {v.name}
                    {!v.activeOnDate && (
                      <span className="badge badge-warning badge-soft ml-2 badge-sm">não ativo na data</span>
                    )}
                    {(v.fees === "none" || v.fees === "partial") && (
                      <span className="badge badge-ghost ml-2 badge-sm">
                        {feeEngagementLabels[v.fees].toLowerCase()} no ano
                      </span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      data-bare
                      className="font-mono tabular-nums underline-offset-2 hover:underline"
                      onClick={() => setShown(v)}
                      aria-label={`Mostrar código de ${v.name} em tela cheia`}
                    >
                      {formatVoterCode(v.code)}
                    </button>
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      className="toggle toggle-success"
                      checked={v.present}
                      aria-label={`${v.name} presente`}
                      // O valor vai calculado aqui: quando a chamada roda, o React já devolveu o interruptor ao status antigo.
                      onChange={() =>
                        act.run({
                          ok: v.present ? `${v.name}: ausente` : `${v.name}: presente`,
                          call: () =>
                            api.orgs[":orgId"].elections[":id"].voters[":voterId"].$patch({
                              param: { ...param, voterId: v.id },
                              json: { present: !v.present },
                            }),
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      className="toggle"
                      checked={v.canBeElected}
                      aria-label={`${v.name} pode ser votado`}
                      onChange={() =>
                        act.run({
                          ok: "Elegibilidade atualizada",
                          call: () =>
                            api.orgs[":orgId"].elections[":id"].voters[":voterId"].$patch({
                              param: { ...param, voterId: v.id },
                              json: { canBeElected: !v.canBeElected },
                            }),
                        })
                      }
                    />
                  </td>
                  <td className="flex justify-end gap-1">
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={`Copiar link de votação de ${v.name}`}
                      title="Copiar link com o código"
                      onClick={() => copyLink(v)}
                    >
                      <Link2 aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={`Enviar código para ${v.name} pelo WhatsApp`}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: `Enviar o código para ${v.name}`,
                            message: presenceWarning,
                            confirmLabel: "Abrir WhatsApp",
                          })
                        )
                          window.open(whatsappHref(v), "_blank", "noreferrer");
                      }}
                    >
                      <MessageCircle aria-hidden className="size-4" />
                    </button>
                    {!v.participated && (
                      <button
                        type="button"
                        className="btn-ghost"
                        aria-label={`Remover ${v.name}`}
                        onClick={async () => {
                          if (
                            await confirm({
                              message: `Remover ${v.name} da lista de eleitores?`,
                              confirmLabel: "Remover",
                              danger: true,
                            })
                          )
                            act.run({
                              ok: "Eleitor removido",
                              call: () =>
                                api.orgs[":orgId"].elections[":id"].voters[":voterId"].$delete({
                                  param: { ...param, voterId: v.id },
                                }),
                            });
                        }}
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-base-content/70">
          Quem já indicou, foi indicado, concorreu ou votou não pode ser removido: use "Pode ser votado" desligado. Se o
          estatuto exige estar em dia com a contribuição, a lista marca quem não pagou ou pagou menos da metade no ano.
        </p>
      </section>

      <section aria-labelledby="offices-title" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="offices-title" className="m-0">
            Cargos
          </h2>
          <button
            type="button"
            onClick={() =>
              setOffice({
                name: "",
                position: s.offices.length + 1,
                rule: "absolute",
                maxNominations: 3,
                mandateRole: "",
              })
            }
          >
            <Plus aria-hidden className="size-4" /> Adicionar cargo
          </button>
        </div>
        <div className="overflow-x-auto rounded-box border border-base-300 bg-base-100">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Ordem</th>
                <th scope="col">Cargo</th>
                <th scope="col">Regra</th>
                <th scope="col">Indicações por eleitor</th>
                <th scope="col">Na diretoria</th>
                <th scope="col">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {s.offices.map((o) => (
                <tr key={o.id}>
                  <td className="tabular-nums">{o.position}</td>
                  <td>{o.name}</td>
                  <td>{electionRuleLabels[o.rule]}</td>
                  <td className="tabular-nums">{o.maxNominations || "Sem indicação"}</td>
                  <td>{o.mandateRole ? roleLabels[o.mandateRole] : "—"}</td>
                  <td className="flex justify-end gap-1">
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={`Editar ${o.name}`}
                      onClick={() => editOffice(o)}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </button>
                    {!o.started && (
                      <button
                        type="button"
                        className="btn-ghost"
                        aria-label={`Remover ${o.name}`}
                        onClick={async () => {
                          if (
                            await confirm({
                              message: `Remover o cargo ${o.name}?`,
                              confirmLabel: "Remover",
                              danger: true,
                            })
                          )
                            act.run({
                              ok: "Cargo removido",
                              call: () =>
                                api.orgs[":orgId"].elections[":id"].offices[":officeId"].$delete({
                                  param: { ...param, officeId: o.id },
                                }),
                            });
                        }}
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-base-content/70">
          Depois que a votação de um cargo começa, a regra e as indicações ficam fixas e ele não pode ser removido.
        </p>
      </section>

      <section aria-labelledby="settings-title" className="grid content-start gap-3">
        <h2 id="settings-title" className="m-0">
          Configurações
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSettings({ name: s.election.name, referenceDate: s.election.referenceDate })}
          >
            <Pencil aria-hidden className="size-4" /> Nome e data de referência
          </button>
          {!started && (
            <button
              type="button"
              className="btn-error btn-outline"
              onClick={async () => {
                if (
                  !(await confirm({
                    message: `Excluir a eleição "${s.election.name}"? A lista de eleitores e os cargos dela serão apagados.`,
                    confirmLabel: "Excluir",
                    danger: true,
                  }))
                )
                  return;
                act.run(
                  { ok: "Eleição excluída", call: () => api.orgs[":orgId"].elections[":id"].$delete({ param }) },
                  { onSuccess: () => navigate({ to: "/sociedades/$orgId/eleicoes", params: { orgId } }) },
                );
              }}
            >
              <Trash2 aria-hidden className="size-4" /> Excluir eleição
            </button>
          )}
        </div>
      </section>

      <FormDialog title="Incluir pessoa do cadastro" open={adding} onClose={() => setAdding(false)}>
        <ul className="grid max-h-96 gap-1 overflow-y-auto">
          {others.length === 0 && <li>Todas as pessoas do cadastro já estão na lista.</li>}
          {others.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span>
                {p.fullName}
                {!p.active && <span className="badge badge-warning badge-soft ml-2 badge-sm">não é sócio ativo</span>}
              </span>
              <button
                type="button"
                onClick={() =>
                  act.run({
                    ok: `${p.fullName} entrou na lista`,
                    call: () => api.orgs[":orgId"].elections[":id"].voters.$post({ param, json: { personId: p.id } }),
                  })
                }
              >
                Incluir
              </button>
            </li>
          ))}
        </ul>
      </FormDialog>

      <FormDialog title={shown?.name ?? ""} open={!!shown} onClose={() => setShown(null)}>
        <p className="text-center font-mono text-6xl font-bold tracking-widest tabular-nums">
          {shown && formatVoterCode(shown.code)}
        </p>
        <p className="mt-4 text-center text-base-content/70">Acesse {link} e digite o código.</p>
      </FormDialog>

      <FormDialog
        title={office?.id ? `Editar ${editing?.name ?? "cargo"}` : "Adicionar cargo"}
        open={!!office}
        onClose={() => setOffice(null)}
      >
        {office && (
          <form onSubmit={saveOffice} className="grid gap-3">
            <Field id="office-name" label="Nome do cargo">
              <input
                value={office.name}
                onChange={(e) => setOffice({ ...office, name: e.target.value })}
                required
                maxLength={120}
              />
            </Field>
            <Field id="office-position" label="Ordem">
              <input
                type="number"
                min={1}
                max={99}
                value={office.position}
                onChange={(e) => setOffice({ ...office, position: Number(e.target.value) })}
              />
            </Field>
            <Field
              id="office-rule"
              label="Regra"
              hint={
                editing?.started
                  ? "A votação deste cargo já começou: a regra não muda mais."
                  : "Maioria absoluta: mais da metade dos votos (brancos contam) no 1º e 2º escrutínio; no 3º, vence o mais votado."
              }
            >
              <select
                value={office.rule}
                disabled={editing?.started}
                onChange={(e) => setOffice({ ...office, rule: e.target.value as OfficeDraft["rule"] })}
              >
                <option value="absolute">Maioria absoluta</option>
                <option value="simple">Maioria simples</option>
              </select>
            </Field>
            <Field
              id="office-noms"
              label="Indicações por eleitor"
              hint="0 = sem etapa de indicação: todos que podem ser votados concorrem."
            >
              <input
                type="number"
                min={0}
                max={50}
                value={office.maxNominations}
                disabled={editing?.started}
                onChange={(e) => setOffice({ ...office, maxNominations: Number(e.target.value) })}
              />
            </Field>
            <Field id="office-role" label="Cargo na diretoria" hint="Para lançar o eleito na Diretoria do próximo ano.">
              <select
                value={office.mandateRole}
                onChange={(e) => setOffice({ ...office, mandateRole: e.target.value as ElectedRole | "" })}
              >
                <option value="">Nenhum</option>
                {electedRoles.map((r) => (
                  <option key={r} value={r}>
                    {roleLabels[r]}
                  </option>
                ))}
              </select>
            </Field>
            <button type="submit" disabled={act.isPending}>
              Salvar
            </button>
          </form>
        )}
      </FormDialog>

      <FormDialog title="Nome e data de referência" open={!!settings} onClose={() => setSettings(null)}>
        {settings && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act.run(
                {
                  ok: "Eleição salva",
                  call: () => api.orgs[":orgId"].elections[":id"].$patch({ param, json: settings }),
                },
                { onSuccess: () => setSettings(null) },
              );
            }}
            className="grid gap-3"
          >
            <Field id="settings-name" label="Nome">
              <input
                value={settings.name}
                onChange={(e) => setSettings({ ...settings, name: e.target.value })}
                required
                maxLength={120}
              />
            </Field>
            <Field
              id="settings-date"
              label="Sócios ativos em"
              hint={
                started
                  ? "A votação já começou: a data não muda mais."
                  : "Ao mudar, a lista inclui quem é sócio ativo na nova data."
              }
            >
              <input
                type="date"
                value={settings.referenceDate}
                disabled={started}
                onChange={(e) => setSettings({ ...settings, referenceDate: e.target.value })}
              />
            </Field>
            <button type="submit" disabled={act.isPending}>
              Salvar
            </button>
          </form>
        )}
      </FormDialog>
    </div>
  );
}
