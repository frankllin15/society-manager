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
      <label htmlFor="person-fullName">Nome completo</label>
      <input {...bind("fullName")} autoComplete="off" />
      <label htmlFor="person-email">E-mail</label>
      <input {...bind("email")} type="email" />
      <label htmlFor="person-phone">Telefone</label>
      <input {...bind("phone")} inputMode="tel" />
      <label htmlFor="person-birthDate">Data de nascimento</label>
      <input {...bind("birthDate")} type="date" />
      <label htmlFor="person-sex">Sexo</label>
      <select {...bind("sex")}>{options(sexLabels)}</select>
      <label htmlFor="person-maritalStatus">Estado civil</label>
      <select {...bind("maritalStatus")}>{options(maritalStatusLabels)}</select>
      <label htmlFor="person-education">Escolaridade</label>
      <select {...bind("education")}>{options(educationLabels)}</select>
      <label htmlFor="person-hasChildren">Tem filhos</label>
      <select {...bind("hasChildren")}>{options({ yes: "Sim", no: "Não" })}</select>
      <label htmlFor="person-disability">Deficiência (dado sensível)</label>
      <input {...bind("disability")} aria-describedby="disability-hint" />
      <p id="disability-hint" className="text-xs text-zinc-600">Visível só para a diretoria. Deixe em branco se não houver.</p>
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

const formClass = "grid max-w-sm gap-1 [&>button]:mt-4 [&>button]:justify-self-start";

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
      <h1>Nova pessoa</h1>
      <form onSubmit={submit} className={formClass}>
        <PersonFields form={form} setForm={setForm} />
        <label htmlFor="new-membership-type">Vínculo</label>
        <select
          id="new-membership-type"
          value={membership.type}
          onChange={(e) => setMembership({ ...membership, type: e.target.value as MembershipType | "" })}
        >
          <option value="">Não sócio</option>
          {membershipTypes.map((t) => <option key={t} value={t}>{membershipTypeLabels[t]}</option>)}
        </select>
        {membership.type && (
          <>
            <label htmlFor="new-membership-date">Sócio desde</label>
            <input id="new-membership-date" type="date" value={membership.date} onChange={(e) => setMembership({ ...membership, date: e.target.value })} />
          </>
        )}
        <button type="submit" disabled={create.isPending}>{create.isPending ? "Salvando…" : "Cadastrar"}</button>
        <Errors messages={errors} />
        {create.isError && <p role="alert">{create.error.message}</p>}
      </form>
    </main>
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

  if (person.isPending) return <main><p>Carregando…</p></main>;
  if (person.isError) return <main><p role="alert">{person.error.message}</p></main>;

  return (
    <main>
      <p><Link to="/orgs/$orgId/people" params={{ orgId }}>← Pessoas e sócios</Link></p>
      <h1>{person.data.fullName}</h1>
      <form onSubmit={submit} className={formClass}>
        <PersonFields form={form} setForm={setForm} />
        <button type="submit" disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar"}</button>
        <Errors messages={errors} />
        {save.isError && <p role="alert">{save.error.message}</p>}
        {save.isSuccess && <p role="status">Dados salvos.</p>}
      </form>
      <MembershipSection orgId={orgId} personId={personId} memberships={person.data.memberships} onChange={refresh} />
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
    <section aria-labelledby="membership-title">
      <h2 id="membership-title">Vínculo</h2>
      <p>
        Situação atual:{" "}
        <strong>{open ? `${membershipTypeLabels[open.type]} desde ${formatDate(open.enrolledAt)}` : memberships.length ? "Desligado" : "Não sócio"}</strong>
      </p>

      {memberships.length > 0 && (
        <ol className="my-2 list-decimal pl-5 text-sm">
          {memberships.map((m) => (
            <li key={m.id}>
              {membershipTypeLabels[m.type]}: {formatDate(m.enrolledAt)} {m.leftAt ? `até ${formatDate(m.leftAt)}` : "até hoje"}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor="membership-date">Data</label>
          <input id="membership-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="membership-type">{open ? "Mudar para" : "Arrolar como"}</label>
          <select id="membership-type" value={type} onChange={(e) => setType(e.target.value as MembershipType)}>
            {membershipTypes.map((t) => <option key={t} value={t}>{membershipTypeLabels[t]}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => run.mutate("change")} disabled={run.isPending}>
          {open ? "Mudar tipo" : "Arrolar"}
        </button>
        {open && (
          <button type="button" onClick={() => run.mutate("leave")} disabled={run.isPending}>
            Desarrolar
          </button>
        )}
      </div>
      {run.isError && <p role="alert" className="mt-2">{run.error.message}</p>}
    </section>
  );
}

function Errors({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <ul role="alert" className="mt-2 list-disc pl-5">
      {messages.map((m) => <li key={m}>{m}</li>)}
    </ul>
  );
}
