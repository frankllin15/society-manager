import {
  churchOfficerLabels,
  donationKindLabels,
  donationKinds,
  donorRegistries,
  donorRegistryLabels,
  educationLabels,
  maritalStatusLabels,
  membershipTypeLabels,
  membershipTypes,
  openMembership,
  personDonationSchema,
  personSchema,
  sexLabels,
  today,
  type DonationKind,
  type DonorRegistry,
  type MembershipType,
  type PersonInput,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Copy, KeyRound, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api, apiError } from "../api";
import { authClient } from "../auth-client";
import { FormDialog } from "../components/FormDialog";
import { Field, FormErrors, fieldsetClass } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { useFeedback } from "../components/Feedback";
import { useOrgYear } from "../org-year";
import { useFeeGrid } from "./monthly-fees";
import { formatDate } from "./people";

// Valores do formulário como texto; "" significa "não informado".
type TextKey =
  | "fullName" | "email" | "phone" | "address" | "birthDate" | "sex" | "maritalStatus" | "education" | "profession"
  | "hasChildren" | "childrenCount" | "disability" | "church" | "churchRole" | "umpRole" | "churchOfficer";
export type FormState = Record<TextKey, string> & { registeredDonor: DonorRegistry[] };

export const emptyForm: FormState = {
  fullName: "",
  email: "",
  phone: "",
  address: "",
  birthDate: "",
  sex: "",
  maritalStatus: "",
  education: "",
  profession: "",
  hasChildren: "",
  childrenCount: "",
  disability: "",
  church: "",
  churchRole: "",
  umpRole: "",
  churchOfficer: "",
  registeredDonor: [],
};

type PersonData = { [K in Exclude<TextKey, "hasChildren" | "childrenCount">]: string | null } & {
  hasChildren: boolean | null;
  childrenCount: number | null;
  registeredDonor: DonorRegistry[];
};

/** Formulário preenchido com o que já está no cadastro (ficha da pessoa e área do sócio). */
export function formFromPerson(p: PersonData): FormState {
  const text = (v: string | null) => v ?? "";
  return {
    fullName: p.fullName ?? "",
    email: text(p.email),
    phone: text(p.phone),
    address: text(p.address),
    birthDate: text(p.birthDate),
    sex: text(p.sex),
    maritalStatus: text(p.maritalStatus),
    education: text(p.education),
    profession: text(p.profession),
    hasChildren: p.hasChildren === null ? "" : p.hasChildren ? "yes" : "no",
    childrenCount: p.childrenCount === null ? "" : String(p.childrenCount),
    disability: text(p.disability),
    church: text(p.church),
    churchRole: text(p.churchRole),
    umpRole: text(p.umpRole),
    churchOfficer: text(p.churchOfficer),
    registeredDonor: p.registeredDonor ?? [],
  };
}

export function toInput(f: FormState): unknown {
  const orNull = (v: string) => v || null;
  const hasChildren = f.hasChildren === "" ? null : f.hasChildren === "yes";
  return {
    fullName: f.fullName,
    email: f.email,
    phone: f.phone,
    address: f.address,
    birthDate: orNull(f.birthDate),
    sex: orNull(f.sex),
    maritalStatus: orNull(f.maritalStatus),
    education: orNull(f.education),
    profession: f.profession,
    hasChildren,
    // Quantos filhos só vale quando "Tem filhos" é Sim.
    childrenCount: hasChildren && f.childrenCount !== "" ? Number(f.childrenCount) : null,
    disability: f.disability,
    church: f.church,
    churchRole: f.churchRole,
    umpRole: f.umpRole,
    churchOfficer: orNull(f.churchOfficer),
    registeredDonor: f.registeredDonor,
  };
}

/** Campos da ficha cadastral, nos mesmos grupos da ficha em papel. Cada grupo é um fieldset próprio. */
export function PersonFields({ form, setForm }: { form: FormState; setForm: (f: FormState) => void }) {
  const bind = (key: TextKey) => ({
    id: `person-${key}`,
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  const options = (labels: Record<string, string>, empty = "Não informado") => [
    <option key="" value="">{empty}</option>,
    ...Object.entries(labels).map(([v, l]) => <option key={v} value={v}>{l}</option>),
  ];
  const toggleDonor = (d: DonorRegistry, on: boolean) =>
    setForm({ ...form, registeredDonor: on ? [...form.registeredDonor, d] : form.registeredDonor.filter((x) => x !== d) });

  return (
    <>
      <fieldset className={fieldsetClass}>
        <legend className="fieldset-legend text-base">Identificação e contato</legend>
        <Field id="person-fullName" label="Nome completo" className="md:col-span-2">
          <input {...bind("fullName")} autoComplete="off" />
        </Field>
        <Field id="person-email" label="E-mail">
          <input {...bind("email")} type="email" />
        </Field>
        <Field id="person-phone" label="Telefone">
          <input {...bind("phone")} inputMode="tel" />
        </Field>
        <Field id="person-address" label="Endereço" hint="Rua, número, bairro e cidade." className="md:col-span-2">
          <input {...bind("address")} autoComplete="street-address" />
        </Field>
      </fieldset>

      <fieldset className={fieldsetClass}>
        <legend className="fieldset-legend text-base">Perfil</legend>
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
        <Field id="person-profession" label="Profissão" hint="Ex.: Estudante, Professora, Engenheiro">
          <input {...bind("profession")} />
        </Field>
        <div className="grid grid-cols-2 gap-x-4">
          <Field id="person-hasChildren" label="Tem filhos">
            <select {...bind("hasChildren")}>{options({ yes: "Sim", no: "Não" })}</select>
          </Field>
          {form.hasChildren === "yes" && (
            <Field id="person-childrenCount" label="Quantos?">
              <input {...bind("childrenCount")} type="number" min={1} max={30} inputMode="numeric" />
            </Field>
          )}
        </div>
        <Field id="person-disability" label="Deficiência (dado sensível)" hint="Qual? Visível só para a diretoria. Deixe em branco se não houver." className="md:col-span-2">
          <input {...bind("disability")} />
        </Field>
        <fieldset className="md:col-span-2">
          <legend className="text-sm font-semibold">Cadastrado como doador de</legend>
          <div className="mt-1 flex flex-wrap gap-x-6 gap-y-2">
            {donorRegistries.map((d) => (
              <label key={d} className="mt-0 flex items-center gap-2 font-normal">
                <input type="checkbox" checked={form.registeredDonor.includes(d)} onChange={(e) => toggleDonor(d, e.target.checked)} />
                {donorRegistryLabels[d]}
              </label>
            ))}
          </div>
        </fieldset>
      </fieldset>

      <fieldset className={fieldsetClass}>
        <legend className="fieldset-legend text-base">Dados eclesiásticos</legend>
        <Field id="person-church" label="Igreja" hint="Ex.: Igreja Presbiteriana de Natal" className="md:col-span-2">
          <input {...bind("church")} />
        </Field>
        <Field id="person-churchRole" label="Cargo na igreja" hint="Ex.: Professor da EBD, músico">
          <input {...bind("churchRole")} />
        </Field>
        <Field id="person-umpRole" label="Cargo na UMP" hint="Ex.: Secretário de música">
          <input {...bind("umpRole")} />
        </Field>
        <Field id="person-churchOfficer" label="Oficial da igreja">
          <select {...bind("churchOfficer")}>{options(churchOfficerLabels, "Não")}</select>
        </Field>
      </fieldset>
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
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/pessoas/nova" });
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
      toast(`${person.fullName} cadastrado(a).`);
      navigate({ to: "/sociedades/$orgId/pessoas/$personId", params: { orgId, personId: person.id } });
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
          <PersonFields form={form} setForm={setForm} />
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
            <button type="submit" disabled={create.isPending}>{create.isPending ? "Salvando…" : "Cadastrar pessoa"}</button>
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
        <li><Link to="/sociedades/$orgId/pessoas" params={{ orgId }}>Pessoas</Link></li>
        <li>{current}</li>
      </ul>
    </div>
  );
}

export function PersonPage() {
  const { confirm: ask, toast } = useFeedback();
  const { orgId, personId } = useParams({ from: "/authed/sociedades/$orgId/pessoas/$personId" });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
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
    setForm(formFromPerson(p));
  }, [person.data]);

  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"], exact: true })]);

  // Remover o cadastro (ex.: pessoa cadastrada duas vezes). A API recusa quem tem lançamento ou contribuição no Caixa.
  const remove = useMutation({
    mutationFn: async () => {
      const res = await api.orgs[":orgId"].people[":id"].$delete({ param: { orgId, id: personId } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: async () => {
      toast(`${person.data?.fullName ?? "Pessoa"} removido(a) do cadastro.`);
      queryClient.removeQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"] });
      await navigate({ to: "/sociedades/$orgId/pessoas", params: { orgId } });
    },
  });

  const save = useMutation({
    mutationFn: async (json: PersonInput) => {
      const res = await api.orgs[":orgId"].people[":id"].$patch({ param: { orgId, id: personId }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => {
      toast("Dados salvos.");
      return refresh();
    },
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
            <PersonFields form={form} setForm={setForm} />
            <FormErrors messages={errors} />
            {save.isError && <p role="alert" className="alert alert-error alert-soft">{save.error.message}</p>}
            {remove.isError && <p role="alert" className="alert alert-error alert-soft">{remove.error.message}</p>}
            <div className="card-actions justify-between">
              <button
                type="button"
                className="btn-error btn-outline"
                disabled={remove.isPending}
                onClick={() =>
                  void ask({
                    title: "Remover do cadastro?",
                    message: `Remover ${person.data.fullName}? Saem junto o vínculo de sócio, a presença nas atividades e as doações. Use para cadastro duplicado ou feito por engano; quem saiu da sociedade deve ser desarrolado, não removido. Fica registrado no histórico.`,
                    confirmLabel: "Remover pessoa",
                    danger: true,
                  }).then((ok) => ok && remove.mutate())
                }
              >
                <Trash2 aria-hidden className="size-4" /> Remover pessoa
              </button>
              <button type="submit" disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar dados"}</button>
            </div>
          </div>
        </form>
        <div className="grid content-start gap-6">
          <MembershipSection orgId={orgId} personId={personId} memberships={person.data.memberships} onChange={refresh} />
          <AccessCard orgId={orgId} personId={personId} fullName={person.data.fullName} userId={person.data.userId} access={person.data.access} onChange={refresh} />
          <YearSummary orgId={orgId} personId={personId} />
          <Donations orgId={orgId} personId={personId} />
        </div>
      </div>
    </main>
  );
}

type Access = { username: string | null; email: string | null; mustChangePassword: boolean; tempPasswordExpiresAt: string | null } | null;
type Generated = { username: string; password: string; expiresAt: string; reset: boolean };

/** Login e senha da pessoa: gerar o acesso, redefinir a senha e a mensagem pronta para mandar pelo WhatsApp. */
function AccessCard(props: { orgId: string; personId: string; fullName: string; userId: string | null; access: Access; onChange: () => Promise<unknown> }) {
  const { orgId, personId, fullName, access } = props;
  const { confirm: ask, toast } = useFeedback();
  const session = authClient.useSession();
  const [generated, setGenerated] = useState<Generated | null>(null);
  const isSelf = !!props.userId && props.userId === session.data?.user.id;

  const generate = useMutation({
    mutationFn: async () => {
      const res = await api.orgs[":orgId"].people[":id"].access.$post({ param: { orgId, id: personId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: (data) => {
      setGenerated(data);
      return props.onChange();
    },
  });

  const firstName = fullName.split(" ")[0];
  const message = generated
    ? `Olá, ${firstName}! Este é o seu acesso ao sistema da sociedade:\n\n` +
      `Endereço: ${window.location.origin}\nLogin: ${generated.username}\nSenha provisória: ${generated.password}\n\n` +
      `No primeiro acesso você cria a sua própria senha. A senha provisória vale até ${formatDate(generated.expiresAt.slice(0, 10))}.`
    : "";

  return (
    <section aria-labelledby="access-title" className="card card-border bg-base-100">
      <div className="card-body gap-3">
        <h2 id="access-title" className="card-title mt-0">Acesso ao sistema</h2>
        {!access ? (
          <p className="text-sm text-base-content/70">Sem acesso. Gere um login e uma senha provisória para a pessoa entrar no sistema (Área do sócio ou, se for da diretoria, a gestão).</p>
        ) : (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            <dt className="text-base-content/70">Login</dt>
            <dd className="font-semibold">{access.username ?? "—"}</dd>
            {access.email && (
              <>
                <dt className="text-base-content/70">E-mail</dt>
                <dd className="break-all">{access.email}</dd>
              </>
            )}
            <dt className="text-base-content/70">Situação</dt>
            <dd>
              {access.mustChangePassword ? (
                <span className="badge badge-soft badge-warning h-auto whitespace-normal py-0.5">
                  Aguardando o primeiro acesso{access.tempPasswordExpiresAt ? ` (até ${formatDate(access.tempPasswordExpiresAt.slice(0, 10))})` : ""}
                </span>
              ) : (
                <span className="badge badge-soft badge-success">Senha criada</span>
              )}
            </dd>
          </dl>
        )}
        {generate.isError && <p role="alert" className="alert alert-error alert-soft">{generate.error.message}</p>}
        {isSelf ? (
          <p className="text-sm text-base-content/70">Este é o seu acesso. Para trocar a sua senha, use "Trocar senha" no topo da tela.</p>
        ) : (
          <div className="card-actions">
            {access?.username ? (
              <button
                type="button"
                disabled={generate.isPending}
                onClick={() =>
                  void ask({
                    title: "Redefinir a senha?",
                    message: `${fullName} recebe uma senha provisória nova e sai dos aparelhos onde estava conectado(a). A senha atual deixa de valer.`,
                    confirmLabel: "Redefinir senha",
                  }).then((ok) => ok && generate.mutate())
                }
              >
                <KeyRound aria-hidden className="size-4" /> Redefinir senha
              </button>
            ) : (
              <button type="button" disabled={generate.isPending} onClick={() => generate.mutate()}>
                <KeyRound aria-hidden className="size-4" /> {generate.isPending ? "Gerando…" : "Gerar acesso"}
              </button>
            )}
          </div>
        )}
      </div>

      <FormDialog title={generated?.reset ? "Senha redefinida" : "Acesso gerado"} open={!!generated} onClose={() => setGenerated(null)}>
        {generated && (
          <div className="grid gap-3">
            <p className="text-sm">Envie para {firstName} pelo WhatsApp. <strong>A senha só aparece agora:</strong> depois de fechar, para mandar de novo é preciso redefinir.</p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-box bg-base-200 p-3">
              <dt className="text-base-content/70">Login</dt>
              <dd className="font-mono font-semibold">{generated.username}</dd>
              <dt className="text-base-content/70">Senha provisória</dt>
              <dd className="font-mono font-semibold">{generated.password}</dd>
            </dl>
            <label htmlFor="access-message" className="mt-0">Mensagem pronta</label>
            <textarea id="access-message" readOnly rows={7} value={message} className="text-sm" />
            <div className="modal-action mt-0 justify-between">
              <button type="button" onClick={() => setGenerated(null)}>Fechar</button>
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  void navigator.clipboard.writeText(message).then(
                    () => toast("Mensagem copiada. Cole no WhatsApp da pessoa."),
                    () => toast("Não foi possível copiar. Selecione o texto da mensagem e copie.", "error"),
                  )
                }
              >
                <Copy aria-hidden className="size-4" /> Copiar mensagem
              </button>
            </div>
          </div>
        )}
      </FormDialog>
    </section>
  );
}

/** Doações feitas no ano escolhido no topo (seção "Doações" da ficha da estatística anual). */
function Donations({ orgId, personId }: { orgId: string; personId: string }) {
  const { year } = useOrgYear();
  const { toast } = useFeedback();
  const queryClient = useQueryClient();
  const queryKey = ["orgs", orgId, "people", personId, "donations", year];
  const [items, setItems] = useState<DonationKind[]>([]);
  const [other, setOther] = useState("");

  const saved = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].people[":id"].donations[":year"].$get({ param: { orgId, id: personId, year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  useEffect(() => {
    if (!saved.data) return;
    setItems(saved.data.items);
    setOther(saved.data.other ?? "");
  }, [saved.data]);

  const save = useMutation({
    mutationFn: async () => {
      const json = personDonationSchema.parse({ items, other });
      const res = await api.orgs[":orgId"].people[":id"].donations[":year"].$put({ param: { orgId, id: personId, year: String(year) }, json });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => {
      toast(`Doações de ${year} salvas.`);
      return queryClient.invalidateQueries({ queryKey });
    },
  });

  return (
    <section aria-labelledby="donations-title" className="card card-border bg-base-100">
      <div className="card-body gap-3">
        <h2 id="donations-title" className="card-title mt-0">Doações em {year}</h2>
        {saved.isPending ? (
          <Loading />
        ) : saved.isError ? (
          <p role="alert" className="alert alert-error alert-soft">{saved.error.message}</p>
        ) : (
          <>
            <fieldset>
              <legend className="text-sm text-base-content/70">Marque o que a pessoa doou neste ano.</legend>
              <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-4 gap-y-2">
                {donationKinds.map((d) => (
                  <label key={d} className="mt-0 flex items-center gap-2 font-normal">
                    <input
                      type="checkbox"
                      checked={items.includes(d)}
                      onChange={(e) => setItems(e.target.checked ? [...items, d] : items.filter((x) => x !== d))}
                    />
                    {donationKindLabels[d]}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field id="donations-other" label="Outras">
              <input value={other} onChange={(e) => setOther(e.target.value)} />
            </Field>
            {save.isError && <p role="alert" className="alert alert-error alert-soft">{save.error.message}</p>}
            <div className="card-actions justify-end">
              {/* type="button": o botão principal da página é o "Salvar dados" da ficha. */}
              <button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? "Salvando…" : `Salvar doações de ${year}`}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** Atalhos da ficha: contribuições e atividades da pessoa no ano escolhido no topo. */
function YearSummary({ orgId, personId }: { orgId: string; personId: string }) {
  const { year } = useOrgYear();
  const fees = useFeeGrid(orgId, year);
  const activities = useQuery({
    queryKey: ["orgs", orgId, "activities", year, "person", personId],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].activities.$get({ param: { orgId }, query: { year: String(year), personId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const row = fees.data?.rows.find((r) => r.personId === personId);
  const charges = fees.data && fees.data.feeModel !== "none";

  return (
    <section aria-labelledby="year-summary" className="card card-border bg-base-100">
      <div className="card-body gap-4">
        <h2 id="year-summary" className="card-title mt-0">Em {year}</h2>
        <div className="grid gap-2">
          <h3 className="font-semibold">Contribuições</h3>
          {fees.isPending ? (
            <Loading />
          ) : !charges ? (
            <p className="text-sm text-base-content/70">A sociedade não cobra contribuição em {year}.</p>
          ) : !row ? (
            <p className="text-sm text-base-content/70">Não era sócio ativo em {year}.</p>
          ) : (
            <>
              <p className="text-sm">
                {row.due === 0
                  ? "Nada vencido ainda."
                  : fees.data.feeModel === "annual"
                    ? row.paidDue >= row.due ? "Anuidade paga." : "Anuidade em aberto."
                    : `Pagou ${row.paidDue} de ${row.due} ${row.due === 1 ? "mês vencido" : "meses vencidos"}.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link to="/sociedades/$orgId/contribuicoes" params={{ orgId }} search={{ pagar: personId }} className="btn btn-sm">Registrar pagamento</Link>
                <Link to="/sociedades/$orgId/contribuicoes" params={{ orgId }} className="btn btn-sm btn-ghost">Ver em Contribuições</Link>
              </div>
            </>
          )}
        </div>
        <div className="grid gap-2">
          <h3 className="font-semibold">Atividades de que participou</h3>
          {activities.isPending ? (
            <Loading />
          ) : activities.isError ? (
            <p role="alert" className="text-sm text-error">{activities.error.message}</p>
          ) : activities.data.length === 0 ? (
            <p className="text-sm text-base-content/70">Nenhuma presença marcada em {year}.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {activities.data.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <span className="w-20 shrink-0 text-base-content/70">{formatDate(a.startDate)}</span>
                  <Link to="/sociedades/$orgId/atividades/$activityId" params={{ orgId, activityId: a.id }}>{a.title}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

type Membership = { id: string; type: MembershipType; enrolledAt: string; leftAt: string | null };

const membershipErrors: Record<string, string> = {
  membership_unchanged: "A pessoa já tem esse tipo de vínculo.",
  membership_date_conflict: "A data precisa ser depois do início do vínculo atual e de qualquer vínculo anterior.",
};

function MembershipSection(props: { orgId: string; personId: string; memberships: Membership[]; onChange: () => Promise<unknown> }) {
  const { orgId, personId, memberships, onChange } = props;
  const { toast } = useFeedback();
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
    onSuccess: (_, action) => {
      toast(action === "change" ? `Agora é ${membershipTypeLabels[type].toLowerCase()} desde ${formatDate(date)}.` : `Desarrolado(a) em ${formatDate(date)}.`);
      return onChange();
    },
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
            {open ? "Mudar tipo de sócio" : "Arrolar como sócio"}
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
