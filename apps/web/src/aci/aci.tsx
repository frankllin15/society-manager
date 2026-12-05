import { type DuesBasis, duesBases, duesBasisLabels, formatBRL, formatDate, formatPercent, parseBRL } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { Check, Landmark } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ok } from "../app/api";
import { useOrgYear } from "../app/org-year";
import { useAccounts } from "../app/queries";
import { useAction } from "../app/use-action";
import { EmptyState } from "../components/EmptyState";
import { Field } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { Stat, StatGrid } from "../components/StatGrid";

export function AciPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/aci" });
  const { year } = useOrgYear();
  const [date, setDate] = useState<string | null>(null);
  // Trocar o ano no topo volta a data de referência para o padrão do ano.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o ano é o gatilho, não um valor lido no efeito.
  useEffect(() => setDate(null), [year]);
  const [basis, setBasis] = useState<DuesBasis>("contributors");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [useCustom, setUseCustom] = useState(false);
  const [customText, setCustomText] = useState("");

  const aci = useQuery({
    queryKey: ["orgs", orgId, "aci", year, date],
    queryFn: async () => {
      return ok(
        api.orgs[":orgId"].aci.$get({
          param: { orgId },
          query: date ? { year: String(year), date } : { year: String(year) },
        }),
      );
    },
  });
  const accounts = useAccounts(orgId);

  const act = useAction(setError);

  const data = aci.data;
  const calculated = data?.simulations?.[basis]?.total ?? 0;
  // Só vale o valor informado com a opção marcada e um número válido maior que zero.
  const parsedCustom = useCustom ? parseBRL(customText) : null;
  const informed = parsedCustom && parsedCustom > 0 ? parsedCustom : null;
  const total = informed ?? calculated;
  const confirmed = data?.payments.find((p) => p.status === "confirmed");
  const undone = data?.payments.filter((p) => p.status === "undone") ?? [];
  const errorAlert = error && (
    <p role="alert" className="alert alert-error alert-soft">
      {error}
    </p>
  );

  return (
    <main>
      <PageHeader
        title="ACI"
        description="Anuidade por Contribuição Individual: valor pago à Federação por sócio, calculado sobre o salário mínimo do ano."
      />

      <div className="grid gap-6">
        {aci.isPending && <Loading />}
        {aci.isError && (
          <p role="alert" className="alert alert-error alert-soft">
            {aci.error.message}
          </p>
        )}
        {data && !data.params && (
          <EmptyState
            icon={Landmark}
            action={
              <Link to="/sociedades/$orgId/parametros" params={{ orgId }} className="btn btn-primary">
                Cadastrar em Parâmetros do ano
              </Link>
            }
          >
            <p>Para calcular a ACI de {year}, cadastre o salário mínimo e o % da ACI em Parâmetros do ano.</p>
          </EmptyState>
        )}

        {data?.params && confirmed && (
          <>
            <section
              role="status"
              className="alert alert-success alert-soft grid-flow-row grid-cols-1 items-start text-base-content"
            >
              <h2 className="mt-0 flex items-center gap-2">
                <Check aria-hidden className="size-5 text-success" /> ACI {year} confirmada
              </h2>
              <p>
                {confirmed.total === confirmed.memberCount * confirmed.perMember ? (
                  <>
                    {confirmed.memberCount} sócios × {formatBRL(confirmed.perMember)} ={" "}
                    <strong>{formatBRL(confirmed.total)}</strong>
                  </>
                ) : (
                  <>
                    <strong>{formatBRL(confirmed.total)}</strong>, valor informado manualmente (calculado:{" "}
                    {confirmed.memberCount} sócios × {formatBRL(confirmed.perMember)} ={" "}
                    {formatBRL(confirmed.memberCount * confirmed.perMember)})
                  </>
                )}{" "}
                ({duesBasisLabels[confirmed.basis].toLowerCase()}, data {formatDate(confirmed.referenceDate)}).
                Confirmada por {confirmed.createdByEmail}. O pagamento está lançado no Caixa.
              </p>
              <button
                type="button"
                className="btn-error btn-outline justify-self-start"
                disabled={act.isPending}
                onClick={() =>
                  act.run({
                    call: () => api.orgs[":orgId"].aci[":id"].undo.$post({ param: { orgId, id: confirmed.id } }),
                    ok: "Confirmação desfeita. O lançamento saiu do Caixa.",
                    confirm: {
                      message: "Desfazer a confirmação? O lançamento sai do Caixa e a ACI pode ser confirmada de novo.",
                      confirmLabel: "Desfazer confirmação",
                      danger: true,
                    },
                  })
                }
              >
                Desfazer confirmação
              </button>
            </section>
            {errorAlert}
          </>
        )}

        {data?.params && data.simulations && !confirmed && (
          <>
            <StatGrid>
              <Stat
                label="Valor por sócio"
                value={formatBRL(data.simulations.allActive!.perMember)}
                note={`${formatPercent(data.params.rateBps)}% de ${formatBRL(data.params.minimumWage)} = ${formatBRL(data.simulations.allActive!.exactPerMember)}, arredondado ao real`}
              />
              <Stat label="Sócios ativos" value={data.activeMembers} note={`Em ${formatDate(data.date)}`} />
              <Stat
                label={`Contribuíram em ${year}`}
                value={data.contributingMembers}
                note={`Até ${formatDate(data.date)}`}
              />
              <Stat label="Saldo do caixa" value={formatBRL(data.balance)} note={`Em ${formatDate(data.date)}`} />
            </StatGrid>

            {/* Padrão "Detalhe" do guia: escolhas à esquerda; total, conta e botão juntos à direita (embaixo no celular). */}
            <div className="grid items-start gap-6 lg:grid-cols-3">
              <section aria-labelledby="aci-simulation" className="card card-border bg-base-100 lg:col-span-2">
                <div className="card-body gap-4">
                  <h2 id="aci-simulation" className="card-title mt-0">
                    Simulação
                  </h2>
                  <Field
                    id="aci-date"
                    label="Data de referência"
                    hint="Os sócios e o saldo são contados nesta data. Os números acima mudam junto."
                    className="max-w-xs"
                  >
                    <input type="date" value={data.date} onChange={(e) => e.target.value && setDate(e.target.value)} />
                  </Field>

                  <fieldset>
                    <legend className="font-semibold">Base de cálculo</legend>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      {duesBases.map((b) => {
                        const sim = data.simulations![b]!;
                        const after = data.balance - sim.total;
                        return (
                          <label
                            key={b}
                            className={`mt-0 flex cursor-pointer gap-3 rounded-box border p-4 font-normal ${basis === b ? "border-primary bg-primary/10" : "border-base-300"}`}
                          >
                            <input
                              type="radio"
                              name="aci-basis"
                              value={b}
                              checked={basis === b}
                              onChange={() => setBasis(b)}
                              className="mt-1"
                            />
                            <span className="grid gap-1">
                              <strong>{duesBasisLabels[b]}</strong>
                              <span>
                                {sim.memberCount} sócios × {formatBRL(sim.perMember)} ={" "}
                                <strong>{formatBRL(sim.total)}</strong>
                              </span>
                              <span className={after < 0 ? "text-error" : "text-base-content/70"}>
                                Saldo depois: {formatBRL(after)}
                                {after < 0 && " (falta dinheiro: avalie pedir auxílio ao Conselho)"}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid gap-2">
                    {/* toggle: o guia pede toggle para liga/desliga, e assim não parece mais uma opção da base de cálculo. */}
                    <label className="mt-0 flex w-fit cursor-pointer items-center gap-2 font-normal">
                      <input
                        type="checkbox"
                        className="toggle toggle-primary toggle-sm"
                        checked={useCustom}
                        onChange={(e) => setUseCustom(e.target.checked)}
                      />
                      Usar outro valor (diferente do calculado)
                    </label>
                    {useCustom && (
                      <div className="alert alert-warning alert-soft grid-flow-row grid-cols-1 items-start gap-2 text-sm text-base-content">
                        <p role="note">
                          <strong>Recomendamos usar o valor calculado ({formatBRL(calculated)}).</strong> Use outro
                          valor só para algum ajuste cobrado pela Federação (o arredondamento por sócio já está no
                          cálculo).
                        </p>
                        <p>
                          Se a diferença vem do <strong>número de sócios</strong> (
                          {data.simulations![basis]!.memberCount} na base escolhida), não digite outro valor: corrija o
                          cadastro em{" "}
                          <Link to="/sociedades/$orgId/pessoas" params={{ orgId }}>
                            Pessoas
                          </Link>{" "}
                          (arrolar ou desarrolar, com a data certa) e a ACI será recalculada.
                        </p>
                        <Field id="aci-custom" label="Valor pago (R$)">
                          <input
                            inputMode="decimal"
                            placeholder="0,00"
                            className="w-32 bg-base-100 text-right"
                            value={customText}
                            onChange={(e) => setCustomText(e.target.value)}
                          />
                        </Field>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              <section aria-labelledby="aci-payment" className="card card-border bg-base-100">
                <div className="card-body gap-4">
                  <h2 id="aci-payment" className="card-title mt-0">
                    Pagamento
                  </h2>
                  <dl className="grid gap-1">
                    <dt className="text-sm text-base-content/70">Total a pagar à Federação</dt>
                    <dd className="text-3xl font-bold tabular-nums">{formatBRL(total)}</dd>
                    <dd className="text-sm text-base-content/70">
                      {informed !== null && informed !== calculated
                        ? `Valor informado: ${formatBRL(Math.abs(informed - calculated))} ${informed > calculated ? "a mais" : "a menos"} que o calculado.`
                        : duesBasisLabels[basis]}
                    </dd>
                    <dt className="mt-2 text-sm text-base-content/70">Saldo do caixa depois</dt>
                    <dd className={`font-semibold tabular-nums ${data.balance - total < 0 ? "text-error" : ""}`}>
                      {formatBRL(data.balance - total)}
                    </dd>
                  </dl>
                  <Field id="aci-account" label="Pago pela conta">
                    <select
                      value={accountId || accounts.data?.[0]?.id || ""}
                      onChange={(e) => setAccountId(e.target.value)}
                    >
                      {accounts.data?.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {accounts.data?.length === 0 && (
                    <p role="note" className="alert alert-warning alert-soft text-sm">
                      <span>
                        Cadastre uma conta em{" "}
                        <Link to="/sociedades/$orgId/contas" params={{ orgId }}>
                          Contas
                        </Link>{" "}
                        antes de confirmar.
                      </span>
                    </p>
                  )}
                  {errorAlert}
                  <button
                    type="button"
                    className="btn-primary btn-md w-full"
                    disabled={act.isPending || !accounts.data?.length}
                    onClick={() => {
                      if (useCustom && !informed)
                        return setError('Informe o valor pago (ex.: 162,00) ou desmarque "Usar outro valor".');
                      const note =
                        informed && informed !== calculated
                          ? ` (valor informado; o calculado é ${formatBRL(calculated)})`
                          : "";
                      act.run({
                        call: () =>
                          api.orgs[":orgId"].aci.confirm.$post({
                            param: { orgId },
                            json: {
                              year,
                              date: data.date,
                              basis,
                              accountId: accountId || accounts.data![0]!.id,
                              ...(informed ? { informedTotal: informed } : {}),
                            },
                          }),
                        ok: "Pagamento da ACI confirmado e lançado no Caixa.",
                        confirm: {
                          title: "Confirmar o pagamento da ACI",
                          message: `Pagamento da ACI ${year} de ${formatBRL(total)}${note}. Um lançamento de saída será criado no Caixa em ${formatDate(data.date)}.`,
                          confirmLabel: "Confirmar pagamento",
                        },
                      });
                    }}
                  >
                    {act.isPending ? "Confirmando…" : "Confirmar pagamento"}
                  </button>
                </div>
              </section>
            </div>
          </>
        )}

        {undone.length > 0 && (
          <details className="collapse collapse-arrow border border-base-300 bg-base-100">
            <summary className="collapse-title font-semibold">Confirmações desfeitas ({undone.length})</summary>
            <ul className="collapse-content list-disc pl-9 text-sm">
              {undone.map((p) => (
                <li key={p.id}>
                  {formatBRL(p.total)} ({p.memberCount} sócios, {duesBasisLabels[p.basis].toLowerCase()}), confirmada
                  por {p.createdByEmail}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </main>
  );
}
