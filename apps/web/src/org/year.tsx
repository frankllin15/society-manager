import {
  calculateFederationDues,
  type FeeModel,
  feeModelLabels,
  feeModels,
  formatAmount,
  formatBRL,
  formatPercent,
  parseBRL,
  parsePercent,
  type SocialYearInput,
  socialYearSchema,
} from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { api, ok } from "../app/api";
import { useOrgYear } from "../app/org-year";
import { useEntries } from "../app/queries";
import { useFeedback } from "../components/Feedback";
import { Field, FormErrors, fieldsetClass } from "../components/Field";
import { PageHeader } from "../components/PageHeader";

const empty = {
  feeModel: "monthly" as FeeModel,
  monthlyFee: "",
  minimumWage: "",
  duesRate: "",
  openingBalance: "0,00",
};

const fieldLabels: Record<string, string> = {
  monthlyFee: "Valor da mensalidade",
  minimumWage: "Salário mínimo",
  duesRateBps: "% da ACI",
  openingBalance: "Saldo inicial",
};

export function YearPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/parametros" });
  const { year } = useOrgYear();
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<string[]>([]);

  const years = useQuery({
    queryKey: ["orgs", orgId, "social-years"],
    queryFn: async () => {
      return ok(api.orgs[":orgId"]["social-years"].$get({ param: { orgId } }));
    },
  });

  const saved = years.data?.find((y) => y.year === year);
  // O saldo inicial do ano é o saldo final do anterior, quando o anterior foi usado no sistema.
  const previous = useEntries(orgId, year - 1);
  const previousClosing = previous.data ? (previous.data.rows.at(-1)?.balance ?? previous.data.openingBalance) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: trocar de ano limpa o formulário mesmo quando nenhum dos dois anos está salvo.
  useEffect(() => {
    setForm(
      saved
        ? {
            feeModel: saved.feeModel,
            monthlyFee: formatAmount(saved.monthlyFee),
            minimumWage: formatAmount(saved.minimumWage),
            duesRate: formatPercent(saved.duesRateBps),
            openingBalance: formatAmount(saved.openingBalance),
          }
        : // Ano novo: já vem com o saldo final do anterior.
          { ...empty, openingBalance: previousClosing === null ? empty.openingBalance : formatAmount(previousClosing) },
    );
    setErrors([]);
  }, [saved, year, previousClosing]);

  const save = useMutation({
    mutationFn: async (json: SocialYearInput) => {
      return ok(api.orgs[":orgId"]["social-years"][":year"].$put({ param: { orgId, year: String(year) }, json }));
    },
    onSuccess: () => {
      toast(`Parâmetros de ${year} salvos.`);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = socialYearSchema.safeParse({
      feeModel: form.feeModel,
      // Só a mensalidade usa este valor; nos outros modelos ele fica zerado.
      monthlyFee: form.feeModel === "monthly" ? parseBRL(form.monthlyFee) : 0,
      minimumWage: parseBRL(form.minimumWage),
      duesRateBps: parsePercent(form.duesRate),
      openingBalance: parseBRL(form.openingBalance),
    });
    if (!parsed.success) {
      // null vem de um texto que não é número: mostra o campo em vez da mensagem técnica.
      setErrors(
        parsed.error.issues.map((i) =>
          i.code === "invalid_type" ? `Valor inválido em "${fieldLabels[String(i.path[0])]}".` : i.message,
        ),
      );
      return;
    }
    setErrors([]);
    save.mutate(parsed.data);
  }

  const wage = parseBRL(form.minimumWage);
  const rate = parsePercent(form.duesRate);
  const aci =
    wage && rate !== null
      ? calculateFederationDues({
          basis: "allActive",
          activeMembers: 1,
          contributingMembers: 1,
          minimumWage: wage,
          rateBps: rate,
        })
      : null;

  const set = (key: Exclude<keyof typeof form, "feeModel">) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });

  return (
    <main>
      <PageHeader
        title={`Parâmetros de ${year}`}
        description="Os valores decididos em plenária, que valem para o ano inteiro: contribuição dos sócios, base da ACI e saldo inicial do Caixa."
      />
      <form onSubmit={submit} className="card card-border max-w-4xl bg-base-100">
        <div className="card-body gap-4">
          <fieldset className={fieldsetClass}>
            <legend className="fieldset-legend text-base">Contribuição dos sócios ativos</legend>
            <Field id="feeModel" label="Como os sócios contribuem">
              <select
                value={form.feeModel}
                onChange={(e) => setForm({ ...form, feeModel: e.target.value as FeeModel })}
              >
                {feeModels.map((m) => (
                  <option key={m} value={m}>
                    {feeModelLabels[m]}
                  </option>
                ))}
              </select>
            </Field>
            {form.feeModel === "monthly" && (
              <Field id="monthlyFee" label={`${fieldLabels.monthlyFee} (R$)`} hint="Ex.: 10,00">
                <input inputMode="decimal" value={form.monthlyFee} onChange={set("monthlyFee")} />
              </Field>
            )}
            {form.feeModel === "annual" && (
              <p className="text-sm text-base-content/70 md:col-span-2">
                Anuidade por sócio:{" "}
                {aci === null ? (
                  "preencha o salário mínimo e o % da ACI"
                ) : (
                  <>
                    <strong>{formatBRL(aci.perMember)}</strong> ({formatBRL(aci.exactPerMember)} arredondado ao real
                    mais próximo)
                  </>
                )}{" "}
                — o mesmo valor por sócio da ACI paga à Federação.
              </p>
            )}
          </fieldset>

          <fieldset className={fieldsetClass}>
            <legend className="fieldset-legend text-base">ACI e Caixa</legend>
            <Field
              id="minimumWage"
              label={`${fieldLabels.minimumWage} (R$)`}
              hint="Base do cálculo da ACI. Ex.: 1.621,00"
            >
              <input inputMode="decimal" value={form.minimumWage} onChange={set("minimumWage")} />
            </Field>
            <Field id="duesRate" label={fieldLabels.duesRateBps} hint="Percentual do salário mínimo por sócio. Ex.: 2">
              <input inputMode="decimal" value={form.duesRate} onChange={set("duesRate")} />
            </Field>
            <Field
              id="openingBalance"
              label={`${fieldLabels.openingBalance} (R$)`}
              hint={`Quanto havia em caixa no começo de ${year}.${
                previousClosing === null
                  ? ""
                  : ` O saldo final de ${year - 1} no Caixa é ${formatBRL(previousClosing)}.`
              }`}
            >
              <input inputMode="decimal" value={form.openingBalance} onChange={set("openingBalance")} />
            </Field>
            {previousClosing !== null && parseBRL(form.openingBalance) !== previousClosing && (
              <p role="note" className="alert alert-warning alert-soft text-sm md:col-span-2">
                <span>
                  O saldo inicial está diferente do saldo final de {year - 1} ({formatBRL(previousClosing)}). Se não
                  houve dinheiro fora do Caixa, use o saldo final.
                </span>
                <button
                  type="button"
                  className="btn-sm"
                  onClick={() => setForm({ ...form, openingBalance: formatAmount(previousClosing) })}
                >
                  Usar {formatBRL(previousClosing)}
                </button>
              </p>
            )}
          </fieldset>

          <FormErrors messages={errors} />
          {save.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {save.error.message}
            </p>
          )}
          <div className="card-actions justify-end">
            <button type="submit" disabled={save.isPending}>
              {save.isPending ? "Salvando…" : `Salvar parâmetros de ${year}`}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}
