import { formatBRL, grantSchema, parseBRL, type GrantInput } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { api, apiError } from "../api";
import { formatDate } from "./people";

type Draft = { purpose: string; approvedAmount: string; approvedOn: string; notes: string };
const blank: Draft = { purpose: "", approvedAmount: "", approvedOn: "", notes: "" };
const toText = (cents: number) => formatBRL(cents).replace(/R\$\s?/, "");

function GrantForm(props: { year: number; initial: Draft; submitLabel: string; pending: boolean; onSubmit: (input: GrantInput) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  const bind = (key: keyof Draft) => ({ value: draft[key], onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value }) });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = grantSchema.safeParse({
      year: props.year,
      purpose: draft.purpose,
      approvedAmount: parseBRL(draft.approvedAmount),
      approvedOn: draft.approvedOn || null,
      notes: draft.notes,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(issue?.path[0] === "approvedAmount" && issue.code === "invalid_type" ? "Informe o valor aprovado (ex.: 3.000,00)." : (issue?.message ?? "Dados inválidos."));
    }
    setError(null);
    props.onSubmit(parsed.data);
  }

  return (
    <form onSubmit={submit} className="grid max-w-xl gap-1">
      <label htmlFor="grant-purpose">Finalidade</label>
      <input id="grant-purpose" {...bind("purpose")} placeholder="Ex.: Acampamento e Congresso" />
      <div className="flex flex-wrap gap-3">
        <div className="grid gap-1">
          <label htmlFor="grant-amount">Valor aprovado (R$)</label>
          <input id="grant-amount" inputMode="decimal" className="w-36 text-right" {...bind("approvedAmount")} placeholder="3.000,00" />
        </div>
        <div className="grid gap-1">
          <label htmlFor="grant-date">Aprovada em</label>
          <input id="grant-date" type="date" {...bind("approvedOn")} />
        </div>
      </div>
      <label htmlFor="grant-notes">Observações</label>
      <textarea id="grant-notes" rows={2} className="rounded border border-zinc-300 px-2 py-1" {...bind("notes")} />
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={props.pending}>{props.pending ? "Salvando…" : props.submitLabel}</button>
        {props.onCancel && <button type="button" onClick={props.onCancel}>Cancelar</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function GrantsPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/grants" });
  const queryClient = useQueryClient();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryKey = ["orgs", orgId, "grants", year];

  const grants = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].grants.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const refresh = () => {
    setError(null);
    return queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "grants"] });
  };
  const onError = (e: Error) => setError(e.message);

  const create = useMutation({
    mutationFn: async (json: GrantInput) => {
      const res = await api.orgs[":orgId"].grants.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: refresh,
    onError,
  });
  const update = useMutation({
    mutationFn: async ({ id, json }: { id: string; json: GrantInput }) => {
      const res = await api.orgs[":orgId"].grants[":id"].$patch({ param: { orgId, id }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.orgs[":orgId"].grants[":id"].$delete({ param: { orgId, id } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: refresh,
    onError,
  });

  return (
    <main className="min-w-0">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="mb-0">Verbas do Conselho</h1>
        <label htmlFor="grants-year" className="mt-0">Ano</label>
        <select id="grants-year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[currentYear, currentYear - 1].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>

      {grants.isPending && <p>Carregando…</p>}
      {grants.isError && <p role="alert">{grants.error.message}</p>}
      {error && <p role="alert">{error}</p>}
      {grants.data?.length === 0 && <p className="mt-4">Nenhuma verba cadastrada em {year}.</p>}

      <ul className="mt-4 grid max-w-3xl gap-4">
        {grants.data?.map((g) => (
          <li key={g.id} className="rounded border border-zinc-300 p-4">
            {editing === g.id ? (
              <GrantForm
                year={year}
                initial={{ purpose: g.purpose, approvedAmount: toText(g.approvedAmount), approvedOn: g.approvedOn ?? "", notes: g.notes ?? "" }}
                submitLabel="Salvar"
                pending={update.isPending}
                onSubmit={(json) => update.mutate({ id: g.id, json })}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <h2 className="mt-0">{g.purpose}</h2>
                <p className="text-sm text-zinc-600">
                  Aprovada{g.approvedOn ? ` em ${formatDate(g.approvedOn)}` : ""}: {formatBRL(g.execution.approved)}
                  {g.notes ? ` · ${g.notes}` : ""}
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
                  {[
                    ["Recebido", g.execution.received],
                    ["A receber", g.execution.toReceive],
                    ["Gasto", g.execution.spent],
                    ["Devolvido", g.execution.returned],
                    ["Saldo da verba", g.execution.balance],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded bg-zinc-50 p-2">
                      <dt className="text-xs text-zinc-600">{label}</dt>
                      <dd className={`font-semibold tabular-nums ${label === "Saldo da verba" && (value as number) < 0 ? "text-red-700" : ""}`}>{formatBRL(value as number)}</dd>
                    </div>
                  ))}
                </dl>
                {g.execution.balance < 0 && (
                  <p className="mt-2 text-sm text-red-700">Foi gasto mais do que o recebido: a diferença saiu do caixa da sociedade.</p>
                )}
                {g.entries.length > 0 ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-semibold">Lançamentos ligados ({g.entries.length})</summary>
                    <ul className="mt-1 text-sm">
                      {g.entries.map((t) => (
                        <li key={t.id} className="flex gap-3 border-b border-zinc-100 py-1">
                          <span className="w-24 shrink-0 text-zinc-600">{formatDate(t.date)}</span>
                          <span className="flex-1">{t.description}</span>
                          <span className="tabular-nums">{t.direction === "in" ? "+" : "−"}{formatBRL(t.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <p className="mt-3 text-sm text-zinc-600">Nenhum lançamento ligado. No Caixa, escolha esta verba na coluna "Verba" do recebimento e dos gastos.</p>
                )}
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setEditing(g.id)}>Editar</button>
                  <button
                    type="button"
                    disabled={remove.isPending}
                    onClick={() => window.confirm(`Excluir a verba "${g.purpose}"? Os lançamentos continuam no Caixa, sem a ligação.`) && remove.mutate(g.id)}
                  >
                    Excluir
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      <section aria-labelledby="new-grant" className="mt-6 max-w-3xl">
        <h2 id="new-grant">Nova verba ({year})</h2>
        <GrantForm key={`${year}-${grants.data?.length ?? 0}`} year={year} initial={blank} submitLabel="Cadastrar verba" pending={create.isPending} onSubmit={(json) => create.mutate(json)} />
      </section>
    </main>
  );
}
