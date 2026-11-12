import { ANNUAL_PERIOD, feeModelLabels, formatBRL, registrationSchema } from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { api, apiError } from "../api";
import { dateRange } from "./activities";
import { emptyForm, PersonFields, toInput, type FormState } from "./person";

const monthShort = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export function MemberPage() {
  const { orgId } = useParams({ from: "/authed/member/$orgId" });
  const overview = useQuery({
    queryKey: ["member", orgId],
    queryFn: async () => {
      const res = await api.me.member[":orgId"].$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  if (overview.isPending) return <main><p>Carregando…</p></main>;
  if (overview.isError) return <main><p role="alert">{overview.error.message}</p></main>;
  const o = overview.data;

  return (
    <main className="max-w-3xl">
      <p><Link to="/">← Início</Link></p>
      <h1>{o.organizationName}</h1>

      <section aria-labelledby="my-fees">
        <h2 id="my-fees">Minhas contribuições em {o.year}</h2>
        {o.feeModel === "none" ? (
          <p>A sociedade não cobra contribuição dos sócios em {o.year}.</p>
        ) : o.fees.length === 0 ? (
          <p>Você não tem contribuição prevista em {o.year} (só sócios ativos contribuem).</p>
        ) : (
          o.fees.map((r) => (
            <div key={r.personId} className="mt-2">
              {o.fees.length > 1 && <p className="font-semibold">{r.fullName}</p>}
              <p className="text-sm">
                {feeModelLabels[o.feeModel]}
                {o.feeModel === "monthly" && o.monthlyFee !== null && ` de ${formatBRL(o.monthlyFee)} por mês`}
                {o.feeModel === "annual" && o.annualFee !== null && ` de ${formatBRL(o.annualFee)}`}. Pagos: {r.paidDue} de {r.due} vencidos.
              </p>
              <ul className="mt-2 flex flex-wrap gap-1">
                {(o.feeModel === "annual" ? [ANNUAL_PERIOD] : monthShort.map((_, i) => i + 1)).map((p) => {
                  const paid = r.paid.includes(p);
                  const payable = r.payable.includes(p);
                  const overdue = payable && !paid && (p === ANNUAL_PERIOD ? r.due > r.paidDue : p <= o.cutoffMonth);
                  const name = p === ANNUAL_PERIOD ? `Anuidade ${o.year}` : monthShort[p - 1];
                  const state = paid ? "pago" : !payable ? "não se aplica" : overdue ? "em aberto" : "a vencer";
                  return (
                    <li
                      key={p}
                      className={`rounded border px-2 py-1 text-sm ${paid ? "border-green-300 bg-green-50 text-green-800" : overdue ? "border-red-300 bg-red-50 text-red-800" : "border-zinc-200 text-zinc-500"}`}
                    >
                      {name}: {state}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
        <p className="mt-2 text-xs text-zinc-600">Algum pagamento não aparece? Fale com o tesoureiro: ele registra os pagamentos no sistema.</p>
      </section>

      <section aria-labelledby="my-calendar">
        <h2 id="my-calendar">Próximas atividades</h2>
        {o.activities.length === 0 ? (
          <p>Nenhuma atividade marcada por enquanto.</p>
        ) : (
          <ul className="grid gap-1">
            {o.activities.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-3 border-b border-zinc-200 py-1">
                <span className="w-44 text-sm text-zinc-600">{dateRange(a.startDate, a.endDate)}</span>
                <span className="font-semibold">{a.title}</span>
                {a.location && <span className="text-sm text-zinc-600">{a.location}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {o.profiles[0] && <ProfileForm orgId={orgId} profile={o.profiles[0]} />}
    </main>
  );
}

type Profile = {
  fullName: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  sex: string | null;
  maritalStatus: string | null;
  education: string | null;
  hasChildren: boolean | null;
  disability: string | null;
};

function ProfileForm({ orgId, profile }: { orgId: string; profile: Profile }) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setForm({
      fullName: profile.fullName,
      email: profile.email ?? "",
      phone: profile.phone ?? "",
      birthDate: profile.birthDate ?? "",
      sex: profile.sex ?? "",
      maritalStatus: profile.maritalStatus ?? "",
      education: profile.education ?? "",
      hasChildren: profile.hasChildren === null ? "" : profile.hasChildren ? "yes" : "no",
      disability: profile.disability ?? "",
    });
  }, [profile]);

  const send = useMutation({
    mutationFn: async (json: object) => {
      const res = await fetch(`/api/me/member/${orgId}/profile`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(json) });
      if (!res.ok) throw await apiError(res);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = registrationSchema.safeParse({ ...(toInput(form) as object), consent: consent || undefined });
    if (!parsed.success) return setErrors(parsed.error.issues.map((i) => (i.path[0] === "consent" ? "Marque a autorização de uso dos dados." : i.message)));
    setErrors([]);
    send.mutate(parsed.data);
  }

  return (
    <section aria-labelledby="my-data">
      <h2 id="my-data">Meus dados</h2>
      <p className="text-sm text-zinc-600">Confira e corrija seus dados. A atualização vai para a diretoria, que confere antes de salvar no cadastro.</p>
      {send.isSuccess ? (
        <p role="status" className="mt-2">Atualização enviada. Obrigado! A diretoria vai conferir em breve.</p>
      ) : (
        <form onSubmit={submit} className="mt-2 grid max-w-sm gap-1 [&>button]:mt-4 [&>button]:justify-self-start">
          <PersonFields form={form} setForm={setForm} />
          <label className="mt-4 flex items-start gap-2 font-normal">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Autorizo a diretoria a usar estes dados para o cadastro de sócios e para a estatística anual.</span>
          </label>
          <button type="submit" disabled={send.isPending}>{send.isPending ? "Enviando…" : "Enviar atualização"}</button>
          {errors.length > 0 && (
            <ul role="alert" className="mt-2 list-disc pl-5">
              {errors.map((m) => <li key={m}>{m}</li>)}
            </ul>
          )}
          {send.isError && <p role="alert">{send.error.message}</p>}
        </form>
      )}
    </section>
  );
}
