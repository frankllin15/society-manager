import {
  type DonationKind,
  donationKindLabels,
  donationKinds,
  formatDate,
  type MembershipStatus,
  type MembershipType,
  membershipTypeLabels,
  membershipTypes,
  openMembership,
  type PersonInput,
  personDonationSchema,
  personSchema,
  today,
} from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Copy, KeyRound, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { api, apiError, loadError, ok } from "../app/api";
import { authClient } from "../app/auth-client";
import { useOrgYear } from "../app/org-year";
import { useUnsavedWarning } from "../app/use-unsaved";
import { useValidated } from "../app/use-validated";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { useFeedback } from "../components/Feedback";
import { Field, FormErrors, fieldsetClass } from "../components/Field";
import { FormDialog } from "../components/FormDialog";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { useFeeGrid } from "../fees/fee-grid";
import { emptyForm, formFromPerson, PersonFields, toInput } from "./person-fields";

export function NewPersonPage() {
  const { toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/pessoas/nova" });
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [membership, setMembership] = useState<{ type: MembershipType | ""; date: string }>({
    type: "active",
    date: today(),
  });
  const { errors, validate } = useValidated(personSchema, () => toInput(form));

  const create = useMutation({
    mutationFn: async (json: PersonInput & { membership?: { type: MembershipType; date: string } }) => {
      return ok(api.orgs[":orgId"].people.$post({ param: { orgId }, json }));
    },
    onSuccess: async (person) => {
      toast(`Cadastro de ${person.fullName} criado.`);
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
      <Breadcrumbs
        parent={
          <Link to="/sociedades/$orgId/pessoas" params={{ orgId }}>
            Pessoas
          </Link>
        }
        current="Nova pessoa"
      />
      <PageHeader
        title="Nova pessoa"
        description="Cadastre um sócio, cooperador ou visitante. Só o nome é obrigatório; o resto pode ser completado depois."
      />
      <form onSubmit={submit} className="card card-border max-w-4xl bg-base-100">
        <div className="card-body gap-4">
          <PersonFields form={form} setForm={setForm} />
          <fieldset className={fieldsetClass}>
            <legend className="fieldset-legend text-base">Vínculo com a sociedade</legend>
            <Field id="new-membership-type" label="Vínculo">
              <select
                value={membership.type}
                onChange={(e) => setMembership({ ...membership, type: e.target.value as MembershipType | "" })}
              >
                <option value="">Não sócio</option>
                {membershipTypes.map((t) => (
                  <option key={t} value={t}>
                    {membershipTypeLabels[t]}
                  </option>
                ))}
              </select>
            </Field>
            {membership.type && (
              <Field id="new-membership-date" label="Sócio desde">
                <input
                  type="date"
                  value={membership.date}
                  onChange={(e) => setMembership({ ...membership, date: e.target.value })}
                />
              </Field>
            )}
          </fieldset>
          <FormErrors messages={errors} />
          {create.isError && (
            <p role="alert" className="alert alert-error alert-soft">
              {create.error.message}
            </p>
          )}
          <div className="card-actions justify-end">
            <button type="submit" disabled={create.isPending}>
              {create.isPending ? "Salvando…" : "Cadastrar pessoa"}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}

export function PersonPage() {
  const { confirm: ask, toast } = useFeedback();
  const { orgId, personId } = useParams({ from: "/authed/sociedades/$orgId/pessoas/$personId" });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const queryKey = ["orgs", orgId, "people", personId];
  const [form, setForm] = useState(emptyForm);
  const { errors, validate } = useValidated(personSchema, () => toInput(form));

  const person = useQuery({
    queryKey,
    queryFn: async () => {
      return ok(api.orgs[":orgId"].people[":id"].$get({ param: { orgId, id: personId } }));
    },
  });

  useEffect(() => {
    const p = person.data;
    if (!p) return;
    setForm(formFromPerson(p));
  }, [person.data]);

  // Remover o cadastro (ex.: pessoa cadastrada duas vezes). A API recusa quem tem lançamento ou contribuição no Caixa.
  const remove = useMutation({
    mutationFn: async () => {
      await ok(api.orgs[":orgId"].people[":id"].$delete({ param: { orgId, id: personId } }));
    },
    onSuccess: async () => {
      toast(`Cadastro de ${person.data?.fullName ?? "pessoa"} removido.`);
      queryClient.removeQueries({ queryKey });
      await navigate({ to: "/sociedades/$orgId/pessoas", params: { orgId } });
    },
  });

  // Depois de remover, a tela sai sem perguntar.
  useUnsavedWarning(
    !!person.data &&
      !remove.isPending &&
      !remove.isSuccess &&
      JSON.stringify(form) !== JSON.stringify(formFromPerson(person.data)),
  );

  const save = useMutation({
    mutationFn: async (json: PersonInput) => {
      await ok(api.orgs[":orgId"].people[":id"].$patch({ param: { orgId, id: personId }, json }));
    },
    onSuccess: () => {
      toast("Dados salvos.");
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = validate();
    if (input) save.mutate(input);
  }

  if (person.isPending)
    return (
      <main>
        <Loading />
      </main>
    );
  if (person.isError)
    return (
      <main>
        <p role="alert" className="alert alert-error alert-soft">
          {loadError(person.error, "Pessoa não encontrada. Confira o endereço ou volte para a lista de Pessoas.")}
        </p>
      </main>
    );

  return (
    <main>
      <Breadcrumbs
        parent={
          <Link to="/sociedades/$orgId/pessoas" params={{ orgId }}>
            Pessoas
          </Link>
        }
        current={person.data.fullName}
      />
      <PageHeader
        title={person.data.fullName}
        description="Dados de cadastro da pessoa e o vínculo dela com a sociedade."
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={submit} className="card card-border bg-base-100 lg:col-span-2">
          <div className="card-body gap-4">
            <PersonFields form={form} setForm={setForm} />
            <FormErrors messages={errors} />
            {save.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {save.error.message}
              </p>
            )}
            {remove.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {remove.error.message}
              </p>
            )}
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
              <button type="submit" disabled={save.isPending}>
                {save.isPending ? "Salvando…" : "Salvar dados"}
              </button>
            </div>
          </div>
        </form>
        <div className="grid content-start gap-6">
          <MembershipSection
            key={personId}
            orgId={orgId}
            personId={personId}
            memberships={person.data.memberships}
            status={person.data.status}
          />
          <AccessCard
            orgId={orgId}
            personId={personId}
            fullName={person.data.fullName}
            userId={person.data.userId}
            access={person.data.access}
          />
          <YearSummary orgId={orgId} personId={personId} />
          <Donations orgId={orgId} personId={personId} />
        </div>
      </div>
    </main>
  );
}

type Access = {
  username: string | null;
  email: string | null;
  mustChangePassword: boolean;
  tempPasswordExpiresAt: string | null;
} | null;
type Generated = { username: string; password: string; expiresAt: string; reset: boolean };

/** Login e senha da pessoa: gerar o acesso, redefinir a senha e a mensagem pronta para mandar pelo WhatsApp. */
function AccessCard(props: {
  orgId: string;
  personId: string;
  fullName: string;
  userId: string | null;
  access: Access;
}) {
  const { orgId, personId, fullName, access } = props;
  const { confirm: ask, toast } = useFeedback();
  const session = authClient.useSession();
  const [generated, setGenerated] = useState<Generated | null>(null);
  const isSelf = !!props.userId && props.userId === session.data?.user.id;

  const generate = useMutation({
    mutationFn: async () => {
      return ok(api.orgs[":orgId"].people[":id"].access.$post({ param: { orgId, id: personId } }));
    },
    onSuccess: (data) => {
      setGenerated(data);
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
        <h2 id="access-title" className="card-title mt-0">
          Acesso ao sistema
        </h2>
        {!access ? (
          <p className="text-sm text-base-content/70">
            Sem acesso. Gere um login e uma senha provisória para a pessoa entrar no sistema (Área do sócio ou, se for
            da diretoria, a gestão).
          </p>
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
                  Aguardando o primeiro acesso
                  {access.tempPasswordExpiresAt
                    ? ` (até ${formatDate(access.tempPasswordExpiresAt.slice(0, 10))})`
                    : ""}
                </span>
              ) : (
                <span className="badge badge-soft badge-success">Senha criada</span>
              )}
            </dd>
          </dl>
        )}
        {generate.isError && (
          <p role="alert" className="alert alert-error alert-soft">
            {generate.error.message}
          </p>
        )}
        {isSelf ? (
          <p className="text-sm text-base-content/70">
            Este é o seu acesso. Para trocar a sua senha, use "Trocar senha" no topo da tela.
          </p>
        ) : (
          <div className="card-actions">
            {access?.username ? (
              <button
                type="button"
                disabled={generate.isPending}
                onClick={() =>
                  void ask({
                    title: "Redefinir a senha?",
                    message: `${fullName} recebe uma senha provisória nova e a sessão termina em todos os aparelhos. A senha atual deixa de valer.`,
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

      <FormDialog
        title={generated?.reset ? "Senha redefinida" : "Acesso gerado"}
        open={!!generated}
        onClose={() => setGenerated(null)}
      >
        {generated && (
          <div className="grid gap-3">
            <p className="text-sm">
              Envie para {firstName} pelo WhatsApp. <strong>A senha só aparece agora:</strong> depois de fechar, para
              mandar de novo é preciso redefinir.
            </p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-box bg-base-200 p-3">
              <dt className="text-base-content/70">Login</dt>
              <dd className="font-mono font-semibold">{generated.username}</dd>
              <dt className="text-base-content/70">Senha provisória</dt>
              <dd className="font-mono font-semibold">{generated.password}</dd>
            </dl>
            <label htmlFor="access-message" className="mt-0">
              Mensagem pronta
            </label>
            <textarea id="access-message" readOnly rows={7} value={message} className="text-sm" />
            <div className="modal-action mt-0 justify-between">
              <button type="button" onClick={() => setGenerated(null)}>
                Fechar
              </button>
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
  const queryKey = ["orgs", orgId, "people", personId, "donations", year];
  const [items, setItems] = useState<DonationKind[]>([]);
  const [other, setOther] = useState("");

  const saved = useQuery({
    queryKey,
    queryFn: async () => {
      return ok(
        api.orgs[":orgId"].people[":id"].donations[":year"].$get({
          param: { orgId, id: personId, year: String(year) },
        }),
      );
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
      await ok(
        api.orgs[":orgId"].people[":id"].donations[":year"].$put({
          param: { orgId, id: personId, year: String(year) },
          json,
        }),
      );
    },
    onSuccess: () => {
      toast(`Doações de ${year} salvas.`);
    },
  });

  return (
    <section aria-labelledby="donations-title" className="card card-border bg-base-100">
      <div className="card-body gap-3">
        <h2 id="donations-title" className="card-title mt-0">
          Doações em {year}
        </h2>
        {saved.isPending ? (
          <Loading />
        ) : saved.isError ? (
          <p role="alert" className="alert alert-error alert-soft">
            {saved.error.message}
          </p>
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
            {save.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {save.error.message}
              </p>
            )}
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
      return ok(api.orgs[":orgId"].activities.$get({ param: { orgId }, query: { year: String(year), personId } }));
    },
  });
  const row = fees.data?.rows.find((r) => r.personId === personId);
  const charges = fees.data && fees.data.feeModel !== "none";

  return (
    <section aria-labelledby="year-summary" className="card card-border bg-base-100">
      <div className="card-body gap-4">
        <h2 id="year-summary" className="card-title mt-0">
          Em {year}
        </h2>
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
                    ? row.paidDue >= row.due
                      ? "Anuidade paga."
                      : "Anuidade em aberto."
                    : `Pagou ${row.paidDue} de ${row.due} ${row.due === 1 ? "mês vencido" : "meses vencidos"}.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  to="/sociedades/$orgId/contribuicoes"
                  params={{ orgId }}
                  search={{ pagar: personId }}
                  className="btn btn-sm"
                >
                  Registrar pagamento
                </Link>
                <Link to="/sociedades/$orgId/contribuicoes" params={{ orgId }} className="btn btn-sm btn-ghost">
                  Ver em Contribuições
                </Link>
              </div>
            </>
          )}
        </div>
        <div className="grid gap-2">
          <h3 className="font-semibold">Atividades de que participou</h3>
          {activities.isPending ? (
            <Loading />
          ) : activities.isError ? (
            <p role="alert" className="text-sm text-error">
              {activities.error.message}
            </p>
          ) : activities.data.length === 0 ? (
            <p className="text-sm text-base-content/70">Nenhuma presença marcada em {year}.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {activities.data.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <span className="w-20 shrink-0 text-base-content/70">{formatDate(a.startDate)}</span>
                  <Link to="/sociedades/$orgId/atividades/$activityId" params={{ orgId, activityId: a.id }}>
                    {a.title}
                  </Link>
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

const statusText = (s: MembershipStatus) => {
  if (s.kind === "former") return "Desligado";
  if (s.kind === "non_member") return "Não sócio";
  return `${membershipTypeLabels[s.kind]} desde ${formatDate(s.since!)}${s.until ? `, até ${formatDate(s.until)}` : ""}`;
};

function MembershipSection(props: {
  orgId: string;
  personId: string;
  memberships: Membership[];
  status: MembershipStatus;
}) {
  const { orgId, personId, memberships, status } = props;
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
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: (_, action) => {
      // A próxima mudança não herda a data desta.
      setDate(today());
      toast(
        action === "change"
          ? `Agora é ${membershipTypeLabels[type].toLowerCase()} desde ${formatDate(date)}.`
          : `Saída do rol em ${formatDate(date)}.`,
      );
    },
  });

  return (
    <section aria-labelledby="membership-title" className="card card-border self-start bg-base-100">
      <div className="card-body gap-3">
        <h2 id="membership-title" className="card-title mt-0">
          Vínculo
        </h2>
        <p>
          Situação atual: <strong>{statusText(status)}</strong>
        </p>

        {memberships.length > 0 && (
          <ol className="list-decimal pl-5 text-sm">
            {memberships.map((m) => (
              <li key={m.id}>
                {membershipTypeLabels[m.type]}:{" "}
                {m.leftAt
                  ? `${formatDate(m.enrolledAt)} até ${formatDate(m.leftAt)}`
                  : m.enrolledAt > today()
                    ? `a partir de ${formatDate(m.enrolledAt)}`
                    : `${formatDate(m.enrolledAt)} até hoje`}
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
            {membershipTypes.map((t) => (
              <option key={t} value={t}>
                {membershipTypeLabels[t]}
              </option>
            ))}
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
        {run.isError && (
          <p role="alert" className="alert alert-error alert-soft">
            {run.error.message}
          </p>
        )}
      </div>
    </section>
  );
}
