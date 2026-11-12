import { formatBRL, formatPercent, parseBRL, parsePercent, socialYearSchema, type SocialYearInput } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { api, apiError } from "../api";

const currentYear = new Date().getFullYear();
const empty = { monthlyFee: "", minimumWage: "", duesRate: "", openingBalance: "0,00" };
const toText = (cents: number) => formatBRL(cents).replace(/R\$\s?/, "");

const fieldLabels: Record<string, string> = {
  monthlyFee: "Valor da mensalidade",
  minimumWage: "Salário mínimo",
  duesRateBps: "% do repasse",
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
      monthlyFee: parseBRL(form.monthlyFee),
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

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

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

        <label htmlFor="monthlyFee">{fieldLabels.monthlyFee} (R$)</label>
        <input id="monthlyFee" inputMode="decimal" value={form.monthlyFee} onChange={set("monthlyFee")} placeholder="10,00" />

        <label htmlFor="minimumWage">{fieldLabels.minimumWage} (R$)</label>
        <input id="minimumWage" inputMode="decimal" value={form.minimumWage} onChange={set("minimumWage")} placeholder="1.621,00" />

        <label htmlFor="duesRate">{fieldLabels.duesRateBps}</label>
        <input id="duesRate" inputMode="decimal" value={form.duesRate} onChange={set("duesRate")} placeholder="2" />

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
