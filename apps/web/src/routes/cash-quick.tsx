import { formatBRL, isTransfer, parseBRL, today, transactionCategories, transactionSchema, type TransactionCategory, type TransactionInput } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { ArrowDownLeft, ArrowUpRight, Check, Plus, Wallet } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, apiError } from "../api";
import { AttachmentsCell } from "../components/AttachmentsCell";
import { EmptyState } from "../components/EmptyState";
import { Field, selectedValue } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { currentYear, useOrgYear } from "../org-year";
import { formatDate } from "./people";

type Direction = "in" | "out";
// Mensalidade vai pela tela Contribuições (precisa dos meses) e transferência tem rota própria, como na linha nova do Caixa.
const categoriesOf = (direction: Direction) =>
  Object.entries(transactionCategories)
    .filter(([value, c]) => c.direction === direction && !isTransfer(value) && value !== "monthly_fee")
    .map(([value, c]) => ({ value: value as TransactionCategory, label: c.label }));
const defaultCategory: Record<Direction, TransactionCategory> = { in: "donation", out: "purchase" };

/** Uma entrada ou saída por vez, pensada para o celular: sem a tabela do Caixa. */
export function QuickCashPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/caixa/lancamento-rapido" });
  const search = useSearch({ from: "/authed/sociedades/$orgId/caixa/lancamento-rapido" });
  const { year } = useOrgYear();
  const queryClient = useQueryClient();
  const fetchList = <T,>(key: string, get: () => Promise<Response>) => ({
    queryKey: key === "accounts" || key === "people" ? ["orgs", orgId, key] : ["orgs", orgId, key, year],
    queryFn: async () => {
      const res = await get();
      if (!res.ok) throw await apiError(res);
      return (await res.json()) as T;
    },
  });
  const accounts = useQuery(fetchList<{ id: string; name: string }[]>("accounts", () => api.orgs[":orgId"].accounts.$get({ param: { orgId } })));
  const people = useQuery(fetchList<{ id: string; fullName: string }[]>("people", () => api.orgs[":orgId"].people.$get({ param: { orgId } })));
  const activities = useQuery(
    fetchList<{ id: string; title: string }[]>("activities", () => api.orgs[":orgId"].activities.$get({ param: { orgId }, query: { year: String(year) } })),
  );
  const grants = useQuery(fetchList<{ id: string; purpose: string }[]>("grants", () => api.orgs[":orgId"].grants.$get({ param: { orgId }, query: { year: String(year) } })));
  const book = useQuery({
    queryKey: ["orgs", orgId, "transactions", year],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].transactions.$get({ param: { orgId }, query: { year: String(year) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const [direction, setDirection] = useState<Direction>("out");
  const [form, setForm] = useState({
    amount: "",
    description: "",
    category: defaultCategory.out,
    date: year === currentYear ? today() : `${year}-01-01`,
    accountId: "",
    personId: "",
    activityId: search.atividade ?? "",
    grantId: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; description: string; amount: number; direction: Direction; date: string } | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const accountId = form.accountId || accounts.data?.[0]?.id || "";

  const create = useMutation({
    mutationFn: async (json: TransactionInput) => {
      const res = await api.orgs[":orgId"].transactions.$post({ param: { orgId }, json });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: async (row) => {
      if ("id" in row) setCreated({ id: row.id, description: form.description, amount: parseBRL(form.amount) ?? 0, direction, date: form.date });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "dashboard"] }),
      ]);
    },
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = transactionSchema.safeParse({
      date: form.date,
      description: form.description,
      category: form.category,
      amount: parseBRL(form.amount),
      accountId,
      personId: form.personId || null,
      activityId: form.activityId || null,
      grantId: form.grantId || null,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(issue?.path[0] === "amount" && issue.code === "invalid_type" ? "Informe o valor (ex.: 25,50)." : (issue?.message ?? "Dados inválidos."));
    }
    setError(null);
    create.mutate(parsed.data);
  }

  // Lançar outro mantém tipo, categoria, data e conta: costuma ser uma série do mesmo dia.
  function another() {
    setForm({ ...form, amount: "", description: "", personId: "", activityId: "", grantId: "" });
    setCreated(null);
    create.reset();
  }

  function choose(d: Direction) {
    setDirection(d);
    setForm({ ...form, category: defaultCategory[d] });
  }

  const header = (
    <PageHeader
      title="Lançamento rápido"
      description="Uma entrada ou saída de cada vez, em poucos toques. Para ver tudo ou corrigir, use o Caixa."
    />
  );
  const shell = (content: ReactNode) => (
    <main className="mx-auto w-full max-w-md">
      <div className="breadcrumbs mb-2 py-0 text-sm">
        <ul>
          <li><Link to="/sociedades/$orgId/caixa" params={{ orgId }}>Caixa</Link></li>
          <li>Lançamento rápido</li>
        </ul>
      </div>
      {header}
      {content}
    </main>
  );

  if (accounts.isPending) return shell(<Loading />);
  if (accounts.isError) return shell(<p role="alert" className="alert alert-error alert-soft">{accounts.error.message}</p>);
  if (accounts.data.length === 0) {
    return shell(
      <EmptyState
        icon={Wallet}
        action={<Link to="/sociedades/$orgId/contas" params={{ orgId }} className="btn btn-primary"><Plus aria-hidden className="size-4" /> Cadastrar conta</Link>}
      >
        <p>Antes de lançar, cadastre pelo menos uma conta (por exemplo, a conta do banco e o dinheiro em espécie).</p>
      </EmptyState>,
    );
  }

  if (created) {
    const row = book.data?.rows.find((t) => t.id === created.id);
    return shell(
      <section role="status" className="card card-border bg-base-100">
        <div className="card-body items-center gap-4 text-center">
          <Check aria-hidden className={`size-10 ${created.direction === "in" ? "text-success" : "text-error"}`} />
          <p className="text-base-content">
            {created.direction === "in" ? "Entrada" : "Saída"} de <strong>{formatBRL(created.amount)}</strong> lançada no Caixa em {formatDate(created.date)}.
            <span className="block text-sm text-base-content/70">{created.description}</span>
          </p>
          <div className="w-full">
            <AttachmentsCell
              orgId={orgId}
              transactionId={created.id}
              description={created.description}
              attachments={row?.attachments ?? []}
              onChange={() => queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "transactions"] })}
              onError={setError}
              prominent
            />
          </div>
          {error && <p role="alert" className="alert alert-error alert-soft w-full">{error}</p>}
          <button type="button" className="btn-primary btn-lg btn-block" onClick={another}>
            <Plus aria-hidden className="size-5" /> Lançar outro
          </button>
          <Link to="/sociedades/$orgId/caixa" params={{ orgId }} className="btn btn-ghost btn-block">Ver no Caixa</Link>
        </div>
      </section>,
    );
  }

  return shell(
    <form onSubmit={submit} className="card card-border bg-base-100">
      <div className="card-body gap-4">
        <div role="group" aria-label="Tipo de lançamento" className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={direction === "in"} className={`btn-lg ${direction === "in" ? "btn-success" : "bg-base-100"}`} onClick={() => choose("in")}>
            <ArrowDownLeft aria-hidden className="size-5" /> Entrada
          </button>
          <button type="button" aria-pressed={direction === "out"} className={`btn-lg ${direction === "out" ? "btn-error" : "bg-base-100"}`} onClick={() => choose("out")}>
            <ArrowUpRight aria-hidden className="size-5" /> Saída
          </button>
        </div>

        <Field id="quick-amount" label="Valor (R$)" hint="Use vírgula para os centavos. Ex.: 25,50">
          <input inputMode="decimal" autoComplete="off" className="input-lg text-right text-2xl tabular-nums" value={form.amount} onChange={set("amount")} />
        </Field>
        <Field id="quick-description" label="Descrição" hint={direction === "in" ? "Ex.: Oferta do culto" : "Ex.: Lanche da reunião"}>
          <input autoComplete="off" value={form.description} onChange={set("description")} />
        </Field>
        <Field id="quick-category" label="Categoria">
          <select value={form.category} onChange={set("category")}>
            {categoriesOf(direction).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="quick-date" label="Data">
            <input type="date" value={form.date} onChange={set("date")} />
          </Field>
          <Field id="quick-account" label="Conta">
            <select value={accountId} onChange={set("accountId")}>
              {accounts.data.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>

        <details className="collapse collapse-arrow border border-base-300" open={!!search.atividade || undefined}>
          <summary className="collapse-title font-semibold">Mais detalhes (opcional)</summary>
          <div className="collapse-content grid gap-3">
            <Field id="quick-person" label="Pessoa">
              <select value={form.personId} onChange={set("personId")}>{selectedValue}
                <option value="">Nenhuma</option>
                {people.data?.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
              </select>
            </Field>
            <Field id="quick-activity" label="Atividade">
              <select value={form.activityId} onChange={set("activityId")}>{selectedValue}
                <option value="">Nenhuma</option>
                {activities.data?.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
              </select>
            </Field>
            <Field id="quick-grant" label="Verba do Conselho">
              <select value={form.grantId} onChange={set("grantId")}>{selectedValue}
                <option value="">Nenhuma</option>
                {grants.data?.map((g) => <option key={g.id} value={g.id}>{g.purpose}</option>)}
              </select>
            </Field>
          </div>
        </details>

        {error && <p role="alert" className="alert alert-error alert-soft">{error}</p>}
        <button type="submit" className="btn-lg btn-block" disabled={create.isPending}>
          {create.isPending ? "Lançando…" : direction === "in" ? "Lançar entrada" : "Lançar saída"}
        </button>
      </div>
    </form>,
  );
}
