import { churchOfficerLabels, donorRegistryLabels, educationLabels, maritalStatusLabels, sexLabels } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Inbox, Trash2 } from "lucide-react";
import { api, apiError } from "../api";
import { EmptyState } from "../components/EmptyState";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { useFeedback } from "../components/Feedback";
import { formatDate } from "./people";

type Payload = Record<string, unknown>;

const fieldLabels: [string, string, (v: unknown) => string][] = [
  ["email", "E-mail", String],
  ["phone", "Telefone", String],
  ["address", "Endereço", String],
  ["birthDate", "Nascimento", (v) => formatDate(String(v))],
  ["sex", "Sexo", (v) => sexLabels[v as keyof typeof sexLabels] ?? String(v)],
  ["maritalStatus", "Estado civil", (v) => maritalStatusLabels[v as keyof typeof maritalStatusLabels] ?? String(v)],
  ["education", "Escolaridade", (v) => educationLabels[v as keyof typeof educationLabels] ?? String(v)],
  ["profession", "Profissão", String],
  ["hasChildren", "Tem filhos", (v) => (v ? "Sim" : "Não")],
  ["childrenCount", "Quantos filhos", String],
  ["disability", "Deficiência", String],
  ["registeredDonor", "Doador cadastrado", (v) => (v as string[]).map((d) => donorRegistryLabels[d as keyof typeof donorRegistryLabels] ?? d).join(", ")],
  ["church", "Igreja", String],
  ["churchRole", "Cargo na igreja", String],
  ["umpRole", "Cargo na UMP", String],
  ["churchOfficer", "Oficial da igreja", (v) => churchOfficerLabels[v as keyof typeof churchOfficerLabels] ?? String(v)],
];

function Fields({ payload }: { payload: Payload }) {
  const filled = fieldLabels.filter(([key]) => payload[key] !== null && payload[key] !== undefined && payload[key] !== "" && !(Array.isArray(payload[key]) && payload[key].length === 0));
  if (filled.length === 0) return <p className="text-sm text-base-content/70">Só o nome foi preenchido.</p>;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {filled.map(([key, label, format]) => (
        <div key={key} className="contents">
          <dt className="text-base-content/70">{label}</dt>
          <dd>{format(payload[key])}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RegistrationsPage() {
  const { confirm: ask, toast } = useFeedback();
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/fichas" });
  const queryClient = useQueryClient();
  const queryKey = ["orgs", orgId, "registrations"];
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const data = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.orgs[":orgId"].registrations.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const done = () => {
    setError(null);
    return Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"] })]);
  };
  const onError = (e: Error) => setError(e.message);

  const link = useMutation({
    mutationFn: async (action: "create" | "disable") => {
      const res =
        action === "create"
          ? await api.orgs[":orgId"].registrations.link.$post({ param: { orgId } })
          : await api.orgs[":orgId"].registrations.link.$delete({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: (_, action) => {
      toast(action === "create" ? "Novo link criado. O link antigo deixou de funcionar." : "Link desativado. Ninguém consegue mais enviar ficha por ele.");
      return done();
    },
    onError,
  });
  const decide = useMutation({
    mutationFn: async ({ id, action, personId }: { id: string; action: "approve" | "reject"; personId?: string }) => {
      const param = { orgId, id };
      const res =
        action === "approve"
          ? await api.orgs[":orgId"].registrations[":id"].approve.$post({ param, json: personId ? { personId } : {} })
          : await api.orgs[":orgId"].registrations[":id"].reject.$post({ param });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: (_, { action, personId }) => {
      toast(action === "reject" ? "Ficha descartada." : personId ? "Cadastro atualizado com os dados da ficha." : "Pessoa cadastrada a partir da ficha.");
      return done();
    },
    onError,
  });

  const header = (
    <PageHeader
      title="Fichas cadastrais"
      description="Os sócios preenchem a ficha pelo link e a diretoria confere aqui antes de salvar no cadastro."
    />
  );
  if (data.isPending) return <main>{header}<Loading /></main>;
  if (data.isError) return <main>{header}<p role="alert" className="alert alert-error alert-soft">{data.error.message}</p></main>;

  const url = data.data.token ? `${window.location.origin}/ficha/${data.data.token}` : null;
  const pending = data.data.requests.filter((r) => r.status === "pending");
  const reviewed = data.data.requests.filter((r) => r.status !== "pending");

  return (
    <main>
      {header}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid content-start gap-4">
          {error && <p role="alert" className="alert alert-error alert-soft">{error}</p>}
          <h2 className="mt-0 flex items-center gap-2">
            Aguardando aprovação <span className="badge badge-soft badge-primary">{pending.length}</span>
          </h2>
          {pending.length === 0 && (
            <EmptyState icon={Inbox}>
              <p>Nenhuma ficha nova. Quando alguém enviar a ficha pelo link, ela aparece aqui.</p>
            </EmptyState>
          )}
          {pending.length > 0 && (
            <ul className="grid gap-3">
              {pending.map((r) => {
                const name = String(r.payload.fullName);
                return (
                  <li key={r.id} className="card card-border bg-base-100">
                    <div className="card-body gap-3">
                      <div>
                        <h3 className="card-title">{name}</h3>
                        <p className="text-sm text-base-content/70">Enviada em {new Date(r.createdAt).toLocaleString("pt-BR")}</p>
                      </div>
                      <Fields payload={r.payload} />
                      {r.suggestedPerson && (
                        <p role="note" className="alert alert-warning alert-soft text-sm">
                          Já existe no cadastro: {r.suggestedPerson.fullName}. Atualizar preenche só o que veio na ficha.
                        </p>
                      )}
                      <div className="card-actions">
                        {r.suggestedPerson && (
                          <button type="button" className="btn-primary" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: "approve", personId: r.suggestedPerson!.id })}>
                            Atualizar cadastro de {r.suggestedPerson.fullName}
                          </button>
                        )}
                        <button type="button" className={r.suggestedPerson ? "" : "btn-primary"} disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: "approve" })}>
                          <Check aria-hidden className="size-4" /> {r.suggestedPerson ? "Criar como pessoa nova" : "Aprovar e cadastrar"}
                        </button>
                        <button
                          type="button"
                          className="btn-error btn-outline"
                          disabled={decide.isPending}
                          onClick={() => void ask({ message: `Descartar a ficha de ${name}?`, confirmLabel: "Descartar", danger: true }).then((ok) => ok && decide.mutate({ id: r.id, action: "reject" }))}
                        >
                          <Trash2 aria-hidden className="size-4" /> Descartar
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {reviewed.length > 0 && (
            <details className="collapse collapse-arrow border border-base-300 bg-base-100">
              <summary className="collapse-title font-semibold">Já revisadas ({reviewed.length})</summary>
              <ul className="collapse-content list-disc pl-9 text-sm">
                {reviewed.map((r) => (
                  <li key={r.id}>
                    {String(r.payload.fullName)} · {r.status === "approved" ? "aprovada" : "descartada"}
                    {r.personId && (
                      <>
                        {" · "}
                        <Link to="/sociedades/$orgId/pessoas/$personId" params={{ orgId, personId: r.personId }}>ver cadastro</Link>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <section aria-labelledby="link-title" className="card card-border self-start bg-base-100">
          <div className="card-body gap-3">
            <h2 id="link-title" className="card-title mt-0">Link da ficha</h2>
            {url ? (
              <>
                <p className="text-sm">Envie este link para os sócios (por exemplo, no grupo). Quem tiver o link consegue enviar uma ficha, mas nada entra no cadastro sem aprovação.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label="Link da ficha" readOnly value={url} className="min-w-0 flex-1" onFocus={(e) => e.target.select()} />
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setError("Não foi possível copiar. Selecione o link e copie manualmente."))}
                  >
                    {copied ? <><Check aria-hidden className="size-4" /> Copiado</> : "Copiar link"}
                  </button>
                </div>
                <div className="card-actions">
                  <button type="button" onClick={() => void ask({ message: "Gerar um link novo? O link atual deixa de funcionar.", confirmLabel: "Gerar novo link" }).then((ok) => ok && link.mutate("create"))}>
                    Gerar novo link
                  </button>
                  <button
                    type="button"
                    className="btn-error btn-outline"
                    onClick={() => void ask({ message: "Desativar a ficha? O link atual deixa de funcionar.", confirmLabel: "Desativar", danger: true }).then((ok) => ok && link.mutate("disable"))}
                  >
                    Desativar ficha
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm">A ficha está desativada. Ative para gerar um link e enviar aos sócios.</p>
                <div className="card-actions">
                  <button type="button" className="btn-primary" onClick={() => link.mutate("create")}>Ativar ficha</button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
