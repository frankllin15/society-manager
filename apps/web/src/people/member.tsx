import {
  ANNUAL_PERIOD,
  dateRange,
  type FeePeriodState,
  feeModelLabels,
  formatBRL,
  periodLabel,
  registrationSchema,
} from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { api, ok } from "../app/api";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { FormErrors } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { emptyForm, type FormState, formFromPerson, PersonFields, toInput } from "./person-fields";

const stateText: Record<FeePeriodState, string> = {
  paid: "pago",
  not_member: "não se aplica",
  overdue: "em aberto",
  upcoming: "a vencer",
};

export function MemberPage() {
  const { orgId } = useParams({ from: "/authed/socio/$orgId" });
  const overview = useQuery({
    queryKey: ["member", orgId],
    queryFn: async () => {
      return ok(api.me.member[":orgId"].$get({ param: { orgId } }));
    },
  });

  if (overview.isPending)
    return (
      <main>
        <Loading />
      </main>
    );
  if (overview.isError)
    return (
      <main>
        <p role="alert" className="alert alert-error alert-soft">
          {overview.error.message}
        </p>
      </main>
    );
  const o = overview.data;

  return (
    <main>
      <Breadcrumbs parent={<Link to="/">Suas sociedades</Link>} current={o.organizationName} />
      <PageHeader
        title={o.organizationName}
        description="Suas contribuições, as próximas atividades e os seus dados de cadastro."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid content-start gap-6 lg:col-span-2">
          <section aria-labelledby="my-fees" className="card card-border bg-base-100">
            <div className="card-body gap-2">
              <h2 id="my-fees" className="card-title mt-0">
                Minhas contribuições em {o.year}
              </h2>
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
                      {o.fee !== null && ` de ${formatBRL(o.fee)}${o.feeModel === "monthly" ? " por mês" : ""}`}. Pagos:{" "}
                      {r.paidDue} de {r.due} vencidos.
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-1">
                      {r.periods.map(({ period: p, state }) => {
                        const name = periodLabel(p, p === ANNUAL_PERIOD ? o.year : undefined);
                        return (
                          <li
                            key={p}
                            className={`badge badge-soft capitalize ${state === "paid" ? "badge-success" : state === "overdue" ? "badge-error" : ""}`}
                          >
                            {name}: {stateText[state]}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
              <p className="mt-2 text-xs text-base-content/70">
                Algum pagamento não aparece? Fale com o tesoureiro: ele registra os pagamentos no sistema.
              </p>
            </div>
          </section>

          {o.profiles[0] && <ProfileForm orgId={orgId} profile={o.profiles[0]} />}
        </div>

        <section aria-labelledby="my-calendar" className="card card-border self-start bg-base-100">
          <div className="card-body gap-2">
            <h2 id="my-calendar" className="card-title mt-0">
              Próximas atividades
            </h2>
            {o.activities.length === 0 ? (
              <p>Nenhuma atividade marcada por enquanto.</p>
            ) : (
              <ul className="grid gap-1">
                {o.activities.map((a) => (
                  <li key={a.id} className="flex flex-wrap gap-x-3 border-b border-base-300 py-1 last:border-b-0">
                    <span className="w-44 text-sm text-base-content/70">{dateRange(a.startDate, a.endDate)}</span>
                    <span className="font-semibold">{a.title}</span>
                    {a.location && <span className="text-sm text-base-content/70">{a.location}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

type Profile = Parameters<typeof formFromPerson>[0];

function ProfileForm({ orgId, profile }: { orgId: string; profile: Profile }) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setForm(formFromPerson(profile));
  }, [profile]);

  const send = useMutation({
    mutationFn: async (json: object) => {
      await ok(
        fetch(`/api/me/member/${orgId}/profile`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(json),
        }),
      );
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = registrationSchema.safeParse({ ...(toInput(form) as object), consent: consent || undefined });
    if (!parsed.success)
      return setErrors(
        parsed.error.issues.map((i) =>
          i.path[0] === "consent" ? "Marque a autorização de uso dos dados." : i.message,
        ),
      );
    setErrors([]);
    send.mutate(parsed.data);
  }

  return (
    <section aria-labelledby="my-data" className="card card-border bg-base-100">
      <div className="card-body gap-4">
        <div>
          <h2 id="my-data" className="card-title mt-0">
            Meus dados
          </h2>
          <p className="text-sm text-base-content/70">
            Confira e corrija seus dados. A atualização vai para a diretoria, que confere antes de salvar no cadastro.
          </p>
        </div>
        {send.isSuccess ? (
          <p role="status" className="alert alert-success alert-soft">
            Atualização enviada. Obrigado! A diretoria vai conferir em breve.
          </p>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <PersonFields form={form} setForm={setForm} />
            <label className="mt-0 flex items-start gap-2 font-normal">
              <input
                type="checkbox"
                className="mt-1"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>Autorizo a diretoria a usar estes dados para o cadastro de sócios e para a estatística anual.</span>
            </label>
            <FormErrors messages={errors} />
            {send.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {send.error.message}
              </p>
            )}
            <div className="card-actions justify-end">
              <button type="submit" disabled={send.isPending}>
                {send.isPending ? "Enviando…" : "Enviar atualização"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
