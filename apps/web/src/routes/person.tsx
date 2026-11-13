import {
  educationLabels,
  maritalStatusLabels,
  membershipTypeLabels,
  membershipTypes,
  openMembership,
  personSchema,
  sexLabels,
  today,
  type MembershipType,
  type PersonInput,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { api, apiError } from "../api";
import { Field, FormErrors, fieldsetClass } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { formatDate } from "./people";

// Valores do formulário como texto; "" significa "não informado".
export type FormState = Record<
  "fullName" | "email" | "phone" | "birthDate" | "sex" | "maritalStatus" | "education" | "hasChildren" | "disability",
  string
>;

export const emptyForm: FormState = {
  fullName: "",
  email: "",
  phone: "",
  birthDate: "",
  sex: "",
  maritalStatus: "",
  education: "",
  hasChildren: "",
  disability: "",
};

export function toInput(f: FormState): unknown {
  const orNull = (v: string) => v || null;
  return {
    fullName: f.fullName,
    email: f.email,
    phone: f.phone,
    birthDate: orNull(f.birthDate),
    sex: orNull(f.sex),
    maritalStatus: orNull(f.maritalStatus),
    education: orNull(f.education),
    hasChildren: f.hasChildren === "" ? null : f.hasChildren === "yes",
    disability: f.disability,
  };
}

export function PersonFields({ form, setForm }: { form: FormState; setForm: (f: FormState) => void }) {
  const bind = (key: keyof FormState) => ({
    id: `person-${key}`,
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  const options = (labels: Record<string, string>) => [
    <option key="" value="">Não informado</option>,
    ...Object.entries(labels).map(([v, l]) => <option key={v} value={v}>{l}</option>),
  ];

  return (
    <>
      <Field id="person-fullName" label="Nome completo" className="md:col-span-2">
        <input {...bind("fullName")} autoComplete="off" />
      </Field>
      <Field id="person-email" label="E-mail">
        <input {...bind("email")} type="email" />
      </Field>
      <Field id="person-phone" label="Telefone">
        <input {...bind("phone")} inputMode="tel" />
      </Field>
      <Field id="person-birthDate" label="Data de nascimento">
        <input {...bind("birthDate")} type="date" />
      </Field>
      <Field id="person-sex" label="Sexo">
        <select {...bind("sex")}>{options(sexLabels)}</select>
      </Field>
      <Field id="person-maritalStatus" label="Estado civil">
        <select {...bind("maritalStatus")}>{options(maritalStatusLabels)}</select>
      </Field>
      <Field id="person-education" label="Escolaridade">
        <select {...bind("education")}>{options(educationLabels)}</select>
      </Field>
      <Field id="person-hasChildren" label="Tem filhos">
        <select {...bind("hasChildren")}>{options({ yes: "Sim", no: "Não" })}</select>
      </Field>
      <Field id="person-disability" label="Deficiência (dado sensível)" hint="Visível só para a diretoria. Deixe em branco se não houver.">
        <input {...bind("disability")} />
      </Field>
    </>
  );
}

function useValidated(form: FormState) {
  const [errors, setErrors] = useState<string[]>([]);
  const validate = (): PersonInput | null => {
    const parsed = personSchema.safeParse(toInput(form));
    setErrors(parsed.success ? [] : parsed.error.issues.map((i) => i.message));
    return parsed.success ? parsed.data : null;
  };
  return { errors, validate };
}

export function NewPersonPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/people/new" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyForm);
  const [membership, setMembership] = useState<{ type: MembershipType | ""; date: string }>({ type: "active", date: today() });
  const { errors, validate } = useValidated(form);

  const create = useMutation({
    mutationFn: async (json: PersonInput & { membership?: { type: MembershipType; date: string } }) => {
      const res = await api.orgs[":orgId"].people.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: async (person) => {
      await queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"] });
      navigate({ to: "/orgs/$orgId/people/$personId", params: { orgId, personId: person.id } });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = validate();
    if (!input) return;
    create.mutate(membership.type ? { ...input, membership: { type: membership.type, date: membership.date } } : input);
  }

  return (
    <main>
      <Breadcrumbs orgId={orgId} current="Nova pessoa" />
      <PageHeader title="Nova pessoa" description="Cadastre um sócio, cooperador ou visitante. Só o nome é obrigatório; o resto pode ser completado depois." />
      <form onSubmit={submit} className="card card-border max-w-4xl bg-base-100">
        <div className="card-body gap-4">
          <fieldset className={fieldsetClass}>
            <legend className="fieldset-legend text-base">Dados pessoais</legend>
            <PersonFields form={form} setForm={setForm} />
          </fieldset>
          <fieldset className={fieldsetClass}>
            <legend className="fieldset-legend text-base">Vínculo com a sociedade</legend>
            <Field id="new-membership-type" label="Vínculo">
              <select value={membership.type} onChange={(e) => setMembership({ ...membership, type: e.target.value as MembershipType | "" })}>
                <option value="">Não sócio</option>
                {membershipTypes.map((t) => <option key={t} value={t}>{membershipTypeLabels[t]}</option>)}
              </select>
            </Field>
            {membership.type && (
              <Field id="new-membership-date" label="Sócio desde">
                <input type="date" value={membership.date} onChange={(e) => setMembership({ ...membership, date: e.target.value })} />
              </Field>
            )}
          </fieldset>
          <FormErrors messages={errors} />
          {create.isError && <p role="alert" className="alert alert-error alert-soft">{create.error.message}</p>}
          <div className="card-actions justify-end">
            <button type="submit" disabled={create.isPending}>{create.isPending ? "Salvando…" : "Cadastrar"}</button>
          </div>
        </div>
      </form>
    </main>
  );
}

function Breadcrumbs({ orgId, current }: { orgId: string; current: string }) {
  return (
    <div className="breadcrumbs mb-2 py-0 text-sm">
      <ul>
        <li><Link to="/orgs/$orgId/people" params={{ orgId }}>Pessoas</Link></li>
        <li>{current}</li>
      </ul>
    </div>
  );
}

export function PersonPage() {
  const { orgId, personId } = useParams({ from: "/authed/orgs/$orgId/people/$personId" });
  const queryClient = useQueryClient();
  const queryKey = ["orgs", orgId, "people", personId];
  const [form, setForm] = useState(emptyForm);
  const { errors, validate } = useValidated(form);

  const person = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].people[":id"].$get({ param: { orgId, id: personId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  useEffect(() => {
    const p = person.data;
    if (!p) return;
    setForm({
      fullName: p.fullName,
      email: p.email ?? "",
      phone: p.phone ?? "",
      birthDate: p.birthDate ?? "",
      sex: p.sex ?? "",
      maritalStatus: p.maritalStatus ?? "",
      education: p.education ?? "",
      hasChildren: p.hasChildren === null ? "" : p.hasChildren ? "yes" : "no",
      disability: p.disability ?? "",
    });
  }, [person.data]);

  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"], exact: true })]);

  const save = useMutation({
    mutationFn: async (json: PersonInput) => {
      const res = await api.orgs[":orgId"].people[":id"].$patch({ param: { orgId, id: personId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: refresh,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = validate();
    if (input) save.mutate(input);
  }

  if (person.isPending) return <main><Loading /></main>;
  if (person.isError) return <main><p role="alert" className="alert alert-error alert-soft">{person.error.message}</p></main>;

  return (
    <main>
      <Breadcrumbs orgId={orgId} current={person.data.fullName} />
      <PageHeader title={person.data.fullName} description="Dados de cadastro da pessoa e o vínculo dela com a sociedade." />
      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={submit} className="card card-border bg-base-100 lg:col-span-2">
          <div className="card-body gap-4">
            <fieldset className={fieldsetClass}>
              <legend className="fieldset-legend text-base">Dados pessoais</legend>
              <PersonFields form={form} setForm={setForm} />
            </fieldset>
            <FormErrors messages={errors} />
            {save.isError && <p role="alert" className="alert alert-error alert-soft">{save.error.message}</p>}
            {save.isSuccess && <p role="status" className="alert alert-success alert-soft">Dados salvos.</p>}
            <div className="card-actions justify-end">
              <button type="submit" disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar"}</button>
            </div>
          </div>
        </form>
        <MembershipSection orgId={orgId} personId={personId} memberships={person.data.memberships} onChange={refresh} />
      </div>
    </main>
  );
}

type Membership = { id: string; type: MembershipType; enrolledAt: string; leftAt: string | null };

const membershipErrors: Record<string, string> = {
  membership_unchanged: "A pessoa já tem esse tipo de vínculo.",
  membership_date_conflict: "A data precisa ser depois do início do vínculo atual e de qualquer vínculo anterior.",
};

function MembershipSection(props: { orgId: string; personId: string; memberships: Membership[]; onChange: () => Promise<unknown> }) {
  const { orgId, personId, memberships, onChange } = props;
  const open = openMembership(memberships);
  const [type, setType] = useState<MembershipType>("active");
  const [date, setDate] = useState(today());
  // Sugere sempre o tipo oposto ao atual, inclusive logo depois de uma mudança.
  useEffect(() => setType(open?.type === "active" ? "cooperating" : "active"), [open?.type]);

  const run = useMutation({
    mutationFn: async (action: "change" | "leave") => {
      const param = { orgId, id: personId };
      const res =
        action === "change"
          ? await api.orgs[":orgId"].people[":id"].memberships.$post({ param, json: { type, date } })
          : await api.orgs[":orgId"].people[":id"].memberships.leave.$post({ param, json: { date } });
      if (!res.ok) {
        const body = (await res.clone().json().catch(() => ({}))) as { error?: string };
        throw body.error && membershipErrors[body.error] ? new Error(membershipErrors[body.error]) : await apiError(res);
      }
    },
    onSuccess: onChange,
  });

  return (
    <section aria-labelledby="membership-title" className="card card-border self-start bg-base-100">
      <div className="card-body gap-3">
        <h2 id="membership-title" className="card-title mt-0">Vínculo</h2>
        <p>
          Situação atual:{" "}
          <strong>{open ? `${membershipTypeLabels[open.type]} desde ${formatDate(open.enrolledAt)}` : memberships.length ? "Desligado" : "Não sócio"}</strong>
        </p>

        {memberships.length > 0 && (
          <ol className="list-decimal pl-5 text-sm">
            {memberships.map((m) => (
              <li key={m.id}>
                {membershipTypeLabels[m.type]}: {formatDate(m.enrolledAt)} {m.leftAt ? `até ${formatDate(m.leftAt)}` : "até hoje"}
              </li>
            ))}
          </ol>
        )}

        <div className="divider my-0" />
        <Field id="membership-date" label="Data">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field id="membership-type" label={open ? "Mudar para" : "Arrolar como"}>
          <select value={type} onChange={(e) => setType(e.target.value as MembershipType)}>
            {membershipTypes.map((t) => <option key={t} value={t}>{membershipTypeLabels[t]}</option>)}
          </select>
        </Field>
        <div className="card-actions">
          <button type="button" onClick={() => run.mutate("change")} disabled={run.isPending}>
            {open ? "Mudar tipo" : "Arrolar"}
          </button>
          {open && (
            <button type="button" onClick={() => run.mutate("leave")} disabled={run.isPending}>
              Desarrolar
            </button>
          )}
        </div>
        {run.isError && <p role="alert" className="alert alert-error alert-soft">{run.error.message}</p>}
      </div>
    </section>
  );
}
