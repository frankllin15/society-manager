import { duesBases, duesBasisLabels, formatBRL, formatPercent, parseBRL, type DuesBasis } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "../components/Feedback";
import { useOrgYear } from "../org-year";
import { formatDate } from "./people";

const aciErrors: Record<string, string> = {
  aci_already_confirmed: "A ACI deste ano já foi confirmada. Para mudar, desfaça a confirmação primeiro.",
  aci_no_params: "Cadastre o salário mínimo e o % da ACI em Parâmetros do ano.",
  aci_no_members: "Não há sócios nesta base na data escolhida.",
  aci_date_outside_year: "A data do pagamento precisa estar dentro do ano da ACI.",
};

async function aciError(res: Response) {
  const body = (await res.clone().json().catch(() => ({}))) as { error?: string };
  return body.error && aciErrors[body.error] ? new Error(aciErrors[body.error]) : apiError(res);
}

export function AciPage() {
  const { confirm: ask } = useFeedback();
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/aci" });
  const queryClient = useQueryClient();
  const { year } = useOrgYear();
  const [date, setDate] = useState<string | null>(null);
  // Trocar o ano no topo volta a data de referência para o padrão do ano.
  useEffect(() => setDate(null), [year]);
  const [basis, setBasis] = useState<DuesBasis>("contributors");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [useCustom, setUseCustom] = useState(false);
  const [customText, setCustomText] = useState("");

  const aci = useQuery({
    queryKey: ["orgs", orgId, "aci", year, date],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].aci.$get({ param: { orgId }, query: date ? { year: String(year), date } : { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const accounts = useQuery({
    queryKey: ["orgs", orgId, "accounts"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].accounts.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const refresh = () => {
    setError(null);
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "aci"] }),
      queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "transactions"] }),
    ]);
  };
  const confirm = useMutation({
    mutationFn: async () => {
      const res = await api.orgs[":orgId"].aci.confirm.$post({
        param: { orgId },
        json: { year, date: aci.data!.date, basis, accountId: accountId || accounts.data![0]!.id, ...(informed ? { informedTotal: informed } : {}) },
      });
      if (!res.ok) throw await aciError(res);
    },
    onSuccess: refresh,
    onError: (e: Error) => setError(e.message),
  });
  const undo = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.orgs[":orgId"].aci[":id"].undo.$post({ param: { orgId, id } });
      if (!res.ok) throw await aciError(res);
    },
    onSuccess: refresh,
    onError: (e: Error) => setError(e.message),
  });

  const data = aci.data;
  const calculated = data?.simulations?.[basis]?.total ?? 0;
  // Só vale o valor informado com a opção marcada e um número válido maior que zero.
  const parsedCustom = useCustom ? parseBRL(customText) : null;
  const informed = parsedCustom && parsedCustom > 0 ? parsedCustom : null;
  const confirmed = data?.payments.find((p) => p.status === "confirmed");
  const undone = data?.payments.filter((p) => p.status === "undone") ?? [];

  return (
    <main className="min-w-0">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="mb-0">ACI</h1>
      </div>
      <p className="mt-1 text-sm text-zinc-600">Anuidade por Contribuição Individual: valor pago à Federação por sócio, calculado sobre o salário mínimo do ano.</p>

      {aci.isPending && <p>Carregando…</p>}
      {aci.isError && <p role="alert">{aci.error.message}</p>}
      {data && !data.params && (
        <p className="mt-4">
          Para calcular a ACI de {year}, cadastre o salário mínimo e o % da ACI em{" "}
          <Link to="/orgs/$orgId/year" params={{ orgId }}>Parâmetros do ano</Link>.
        </p>
      )}

      {data?.params && data.simulations && (
        <>
          <p className="mt-4 text-sm">
            {formatPercent(data.params.rateBps)}% de {formatBRL(data.params.minimumWage)} = {formatBRL(data.simulations.allActive!.exactPerMember)}, arredondado ao real
            mais próximo: <strong>{formatBRL(data.simulations.allActive!.perMember)} por sócio</strong>.
          </p>

          {confirmed ? (
            <section role="status" className="mt-4 max-w-2xl rounded border border-green-300 bg-green-50 p-4">
              <h2 className="mt-0">ACI {year} confirmada</h2>
              <p>
                {confirmed.total === confirmed.memberCount * confirmed.perMember ? (
                  <>
                    {confirmed.memberCount} sócios × {formatBRL(confirmed.perMember)} = <strong>{formatBRL(confirmed.total)}</strong>
                  </>
                ) : (
                  <>
                    <strong>{formatBRL(confirmed.total)}</strong>, valor informado manualmente (calculado: {confirmed.memberCount} sócios ×{" "}
                    {formatBRL(confirmed.perMember)} = {formatBRL(confirmed.memberCount * confirmed.perMember)})
                  </>
                )}{" "}
                ({duesBasisLabels[confirmed.basis].toLowerCase()}, data {formatDate(confirmed.referenceDate)}). Confirmada por {confirmed.createdByEmail}. O pagamento
                está lançado no Caixa.
              </p>
              <button
                type="button"
                className="mt-2"
                disabled={undo.isPending}
                onClick={() =>
                  void ask({ message: "Desfazer a confirmação? O lançamento sai do Caixa e a ACI pode ser confirmada de novo.", confirmLabel: "Desfazer confirmação", danger: true }).then((ok) => ok && undo.mutate(confirmed.id))
                }
              >
                Desfazer confirmação
              </button>
            </section>
          ) : (
            <section aria-labelledby="aci-simulation" className="mt-4">
              <h2 id="aci-simulation">Simulação</h2>
              <div className="flex flex-wrap items-end gap-3">
                <div className="grid gap-1">
                  <label htmlFor="aci-date" className="mt-0">Data de referência</label>
                  <input id="aci-date" type="date" value={data.date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-describedby="aci-date-hint" />
                </div>
                <p id="aci-date-hint" className="text-sm text-zinc-600">
                  Na data: {data.activeMembers} sócios ativos, {data.contributingMembers} contribuíram em {year}. Saldo do caixa: {formatBRL(data.balance)}.
                </p>
              </div>

              <fieldset className="mt-4">
                <legend className="font-semibold">Base de cálculo</legend>
                <div className="mt-2 grid max-w-3xl gap-3 sm:grid-cols-2">
                  {duesBases.map((b) => {
                    const sim = data.simulations![b]!;
                    const after = data.balance - sim.total;
                    return (
                      <label
                        key={b}
                        className={`mt-0 flex cursor-pointer gap-3 rounded border p-4 font-normal ${basis === b ? "border-blue-600 bg-blue-50" : "border-zinc-300"}`}
                      >
                        <input type="radio" name="aci-basis" value={b} checked={basis === b} onChange={() => setBasis(b)} className="mt-1" />
                        <span className="grid gap-1">
                          <strong>{duesBasisLabels[b]}</strong>
                          <span>
                            {sim.memberCount} sócios × {formatBRL(sim.perMember)} = <strong>{formatBRL(sim.total)}</strong>
                          </span>
                          <span className={after < 0 ? "text-red-700" : "text-zinc-600"}>
                            Saldo depois: {formatBRL(after)}
                            {after < 0 && " (falta dinheiro: avalie pedir auxílio ao Conselho)"}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="mt-4 max-w-3xl">
                <label className="mt-0 flex items-center gap-2 font-normal">
                  <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} />
                  Usar outro valor (diferente do calculado)
                </label>
                {useCustom && (
                  <div className="mt-2 grid gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
                    <p role="note">
                      <strong>Recomendamos usar o valor calculado ({formatBRL(calculated)}).</strong> Use outro valor só para algum ajuste cobrado pela Federação
                      (o arredondamento por sócio já está no cálculo).
                    </p>
                    <p>
                      Se a diferença vem do <strong>número de sócios</strong> ({data.simulations![basis]!.memberCount} na base escolhida), não digite outro valor:
                      corrija o cadastro em <Link to="/orgs/$orgId/people" params={{ orgId }}>Pessoas</Link> (arrolar ou desarrolar, com a data certa) e a ACI será
                      recalculada.
                    </p>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="grid gap-1">
                        <label htmlFor="aci-custom" className="mt-0">Valor pago (R$)</label>
                        <input id="aci-custom" inputMode="decimal" placeholder="0,00" className="w-32 text-right" value={customText} onChange={(e) => setCustomText(e.target.value)} />
                      </div>
                      {informed !== null && informed !== calculated && (
                        <span>
                          {formatBRL(Math.abs(informed - calculated))} {informed > calculated ? "a mais" : "a menos"} que o calculado. Saldo depois:{" "}
                          {formatBRL(data.balance - informed)}.
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-end gap-3">
                <div className="grid gap-1">
                  <label htmlFor="aci-account" className="mt-0">Pago pela conta</label>
                  <select id="aci-account" value={accountId || accounts.data?.[0]?.id || ""} onChange={(e) => setAccountId(e.target.value)}>
                    {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={confirm.isPending || !accounts.data?.length}
                  onClick={() => {
                    if (useCustom && !informed) return setError("Informe o valor pago (ex.: 162,00) ou desmarque \"Usar outro valor\".");
                    const value = informed ?? calculated;
                    const note = informed && informed !== calculated ? ` (valor informado; o calculado é ${formatBRL(calculated)})` : "";
                    void ask({
                      title: "Confirmar o pagamento da ACI",
                      message: `Pagamento da ACI ${year} de ${formatBRL(value)}${note}. Um lançamento de saída será criado no Caixa em ${formatDate(data.date)}.`,
                      confirmLabel: "Confirmar pagamento",
                    }).then((ok) => ok && confirm.mutate());
                  }}
                >
                  {confirm.isPending ? "Confirmando…" : "Confirmar pagamento"}
                </button>
              </div>
              {accounts.data?.length === 0 && (
                <p className="mt-2 text-sm">
                  Cadastre uma conta em <Link to="/orgs/$orgId/accounts" params={{ orgId }}>Contas</Link> antes de confirmar.
                </p>
              )}
            </section>
          )}
        </>
      )}

      {error && <p role="alert" className="mt-3">{error}</p>}

      {undone.length > 0 && (
        <details className="mt-6 max-w-2xl">
          <summary className="cursor-pointer font-semibold">Confirmações desfeitas ({undone.length})</summary>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {undone.map((p) => (
              <li key={p.id}>
                {formatBRL(p.total)} ({p.memberCount} sócios, {duesBasisLabels[p.basis].toLowerCase()}), confirmada por {p.createdByEmail}
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}
