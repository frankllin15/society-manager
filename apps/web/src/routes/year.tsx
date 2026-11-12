import {
  calculateFederationDues,
  feeModelLabels,
  feeModels,
  formatBRL,
  formatPercent,
  parseBRL,
  parsePercent,
  socialYearSchema,
  type FeeModel,
  type SocialYearInput,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { api, apiError } from "../api";

const currentYear = new Date().getFullYear();
const empty = { feeModel: "monthly" as FeeModel, monthlyFee: "", minimumWage: "", duesRate: "", openingBalance: "0,00" };
const toText = (cents: number) => formatBRL(cents).replace(/R\$\s?/, "");

const fieldLabels: Record<string, string> = {
  monthlyFee: "Valor da mensalidade",
  minimumWage: "Salário mínimo",
  duesRateBps: "% da ACI",
  openingBalance: "Saldo inicial",
};

export function YearPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/year" });
  const queryClient = useQueryClient();
  const [year, setYear] = useState(currentYear);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<string[]>([]);

  const years = useQuery({
    queryKey: ["orgs", orgId, "social-years"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"]["social-years"].$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const saved = years.data?.find((y) => y.year === year);
  useEffect(() => {
    setForm(
      saved
        ? {
            feeModel: saved.feeModel,
            monthlyFee: toText(saved.monthlyFee),
            minimumWage: toText(saved.minimumWage),
            duesRate: formatPercent(saved.duesRateBps),
            openingBalance: toText(saved.openingBalance),
          }
        : empty,
    );
    setErrors([]);
  }, [saved, year]);

  const save = useMutation({
    mutationFn: async (json: SocialYearInput) => {
      const res = await api.orgs[":orgId"]["social-years"][":year"].$put({ param: { orgId, year: String(year) }, json });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "social-years"] }),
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
  const aci = wage && rate !== null ? calculateFederationDues({ basis: "allActive", activeMembers: 1, contributingMembers: 1, minimumWage: wage, rateBps: rate }) : null;

  const set = (key: Exclude<keyof typeof form, "feeModel">) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  return (
    <main>
      <h1>Parâmetros do ano</h1>
      <form onSubmit={submit} className="grid max-w-sm gap-1 [&>button]:mt-4 [&>button]:justify-self-start">
        <label htmlFor="year">Ano</label>
        <select id="year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[currentYear + 1, currentYear, currentYear - 1].map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>

        <label htmlFor="feeModel">Contribuição dos sócios ativos</label>
        <select id="feeModel" value={form.feeModel} onChange={(e) => setForm({ ...form, feeModel: e.target.value as FeeModel })}>
          {feeModels.map((m) => <option key={m} value={m}>{feeModelLabels[m]}</option>)}
        </select>

        {form.feeModel === "monthly" && (
          <>
            <label htmlFor="monthlyFee">{fieldLabels.monthlyFee} (R$)</label>
            <input id="monthlyFee" inputMode="decimal" value={form.monthlyFee} onChange={set("monthlyFee")} placeholder="10,00" />
          </>
        )}

        <label htmlFor="minimumWage">{fieldLabels.minimumWage} (R$)</label>
        <input id="minimumWage" inputMode="decimal" value={form.minimumWage} onChange={set("minimumWage")} placeholder="1.621,00" />

        <label htmlFor="duesRate">{fieldLabels.duesRateBps}</label>
        <input id="duesRate" inputMode="decimal" value={form.duesRate} onChange={set("duesRate")} placeholder="2" />

        {form.feeModel === "annual" && (
          <p className="text-sm text-zinc-600">
            Anuidade por sócio:{" "}
            {aci === null ? (
              "preencha o salário mínimo e o % da ACI"
            ) : (
              <>
                <strong>{formatBRL(aci.perMember)}</strong> ({formatBRL(aci.exactPerMember)} arredondado ao real mais próximo)
              </>
            )}{" "}
            — o mesmo valor por sócio da ACI paga à Federação.
          </p>
        )}

        <label htmlFor="openingBalance">{fieldLabels.openingBalance} (R$)</label>
        <input id="openingBalance" inputMode="decimal" value={form.openingBalance} onChange={set("openingBalance")} />

        <button type="submit" disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar"}</button>
        {errors.length > 0 && (
          <ul role="alert" className="mt-2 list-disc pl-5">
            {errors.map((m) => <li key={m}>{m}</li>)}
          </ul>
        )}
        {save.isError && <p role="alert">{save.error.message}</p>}
        {save.isSuccess && <p role="status">Parâmetros de {year} salvos.</p>}
      </form>
    </main>
  );
}
