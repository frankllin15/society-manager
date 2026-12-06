import {
  blankDraft,
  categoryValue,
  defaultCategory,
  defaultEntryDate,
  draftAfterCreate,
  type EntryDraft,
  type EntryInput,
  formatBRL,
  formatDate,
  parseBRL,
  readCategoryValue,
  today,
  toEntryInput,
} from "@sm/shared";
import { useMutation } from "@tanstack/react-query";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { ArrowDownLeft, ArrowUpRight, Check, Plus, Wallet } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { api, ok } from "../app/api";
import { useOrgYear } from "../app/org-year";
import { useEntries } from "../app/queries";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { EmptyState } from "../components/EmptyState";
import { Field, selectedValue } from "../components/Field";
import { Loading } from "../components/Loading";
import { PageHeader } from "../components/PageHeader";
import { AttachmentsCell } from "./AttachmentsCell";
import { optionList } from "./EditableCell";
import { useCashLookups } from "./lookups";

type Direction = "in" | "out";

/** Uma entrada ou saída por vez, pensada para o celular: sem a tabela do Caixa. */
export function QuickCashPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/caixa/lancamento-rapido" });
  const search = useSearch({ from: "/authed/sociedades/$orgId/caixa/lancamento-rapido" });
  const { year } = useOrgYear();
  const { accounts, personOptions, activityOptions, grantOptions, customCategories, categoryChoices } = useCashLookups(
    orgId,
    year,
  );
  const book = useEntries(orgId, year);

  const [direction, setDirection] = useState<Direction>("out");
  // Sem mês escolhido: a data padrão é a do ano todo.
  const [form, setForm] = useState<EntryDraft>(() =>
    blankDraft({
      date: defaultEntryDate({ year, month: null }, today()),
      accountId: "",
      category: defaultCategory.out,
      activityId: search.atividade ?? "",
    }),
  );
  const [error, setError] = useState<string | null>(null);
  // Dinheiro que só passa pelo caixa (ex.: doações repassadas ao LAE); segue para o próximo, como atividade e verba.
  const [thirdParty, setThirdParty] = useState(false);
  const [created, setCreated] = useState<{
    id: string;
    description: string;
    amount: number;
    direction: Direction;
    date: string;
    links: string;
  } | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });
  const accountId = form.accountId || accounts.data?.[0]?.id || "";
  // Atividade e verba seguem para o próximo lançamento: ficam sempre à vista, mesmo com "Mais detalhes" fechado.
  const labelOf = (options: { value: string; label: string }[], value: string) =>
    options.find((o) => o.value === value)?.label;
  const links = [
    form.activityId && `Atividade: ${labelOf(activityOptions, form.activityId) ?? "—"}`,
    form.grantId && `Verba: ${labelOf(grantOptions, form.grantId) ?? "—"}`,
    thirdParty && "Dinheiro de terceiros",
  ]
    .filter(Boolean)
    .join(" · ");

  const create = useMutation({
    mutationFn: async (json: EntryInput) => {
      return ok(api.orgs[":orgId"].entries.$post({ param: { orgId }, json }));
    },
    onSuccess: async (row) => {
      if ("id" in row)
        setCreated({
          id: row.id,
          description: form.description,
          amount: parseBRL(form.amount) ?? 0,
          direction,
          date: form.date,
          links,
        });
    },
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = toEntryInput({ ...form, accountId });
    if ("error" in r) return setError(r.error);
    setError(null);
    create.mutate({ ...r.input, thirdParty });
  }

  // Lançar outro mantém o tipo e o que o rascunho mantém (data, conta, categoria, atividade e verba, que ficam à vista).
  function another() {
    setForm(draftAfterCreate(form));
    setCreated(null);
    create.reset();
  }

  function choose(d: Direction) {
    setDirection(d);
    setForm({ ...form, category: defaultCategory[d], customCategoryId: "" });
  }

  const header = (
    <PageHeader
      title="Lançamento rápido"
      description="Uma entrada ou saída de cada vez, em poucos toques. Para ver tudo ou corrigir, use o Caixa."
    />
  );
  const shell = (content: ReactNode) => (
    <main className="mx-auto w-full max-w-md">
      <Breadcrumbs
        parent={
          <Link to="/sociedades/$orgId/caixa" params={{ orgId }}>
            Caixa
          </Link>
        }
        current="Lançamento rápido"
      />
      {header}
      {content}
    </main>
  );

  if (accounts.isPending) return shell(<Loading />);
  if (accounts.isError)
    return shell(
      <p role="alert" className="alert alert-error alert-soft">
        {accounts.error.message}
      </p>,
    );
  if (accounts.data.length === 0) {
    return shell(
      <EmptyState
        icon={Wallet}
        action={
          <Link to="/sociedades/$orgId/contas" params={{ orgId }} className="btn btn-primary">
            <Plus aria-hidden className="size-4" /> Cadastrar conta
          </Link>
        }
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
            {created.direction === "in" ? "Entrada" : "Saída"} de <strong>{formatBRL(created.amount)}</strong> lançada
            no Caixa em {formatDate(created.date)}.
            <span className="block text-sm text-base-content/70">{created.description}</span>
            {created.links && <span className="block text-sm text-base-content/70">{created.links}</span>}
          </p>
          <div className="w-full">
            <AttachmentsCell
              orgId={orgId}
              entryId={created.id}
              description={created.description}
              attachments={row?.attachments ?? []}
              onError={setError}
              prominent
            />
          </div>
          {error && (
            <p role="alert" className="alert alert-error alert-soft w-full">
              {error}
            </p>
          )}
          <button type="button" className="btn-primary btn-lg btn-block" onClick={another}>
            <Plus aria-hidden className="size-5" /> Lançar outro
          </button>
          <Link to="/sociedades/$orgId/caixa" params={{ orgId }} className="btn btn-ghost btn-block">
            Ver no Caixa
          </Link>
        </div>
      </section>,
    );
  }

  return shell(
    <form onSubmit={submit} className="card card-border bg-base-100">
      <div className="card-body gap-4">
        {/* biome-ignore lint/a11y/useSemanticElements: grupo de botões de alternância; fieldset mudaria o layout. */}
        <div role="group" aria-label="Tipo de lançamento" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={direction === "in"}
            className={`btn-lg ${direction === "in" ? "btn-success" : "bg-base-100"}`}
            onClick={() => choose("in")}
          >
            <ArrowDownLeft aria-hidden className="size-5" /> Entrada
          </button>
          <button
            type="button"
            aria-pressed={direction === "out"}
            className={`btn-lg ${direction === "out" ? "btn-error" : "bg-base-100"}`}
            onClick={() => choose("out")}
          >
            <ArrowUpRight aria-hidden className="size-5" /> Saída
          </button>
        </div>

        <Field id="quick-amount" label="Valor (R$)" hint="Use vírgula para os centavos. Ex.: 25,50">
          <input
            inputMode="decimal"
            autoComplete="off"
            className="input-lg text-right text-2xl tabular-nums"
            value={form.amount}
            onChange={set("amount")}
          />
        </Field>
        <Field
          id="quick-description"
          label="Descrição"
          hint={direction === "in" ? "Ex.: Oferta do culto" : "Ex.: Lanche da reunião"}
        >
          <input autoComplete="off" value={form.description} onChange={set("description")} />
        </Field>
        <Field id="quick-category" label="Categoria">
          <select
            value={categoryValue(form.category, form.customCategoryId)}
            onChange={(e) => {
              const choice = readCategoryValue(e.target.value, customCategories);
              if (choice) setForm({ ...form, ...choice });
            }}
          >
            {optionList(categoryChoices(direction))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="quick-date" label="Data">
            <input type="date" value={form.date} onChange={set("date")} />
          </Field>
          <Field id="quick-account" label="Conta">
            <select value={accountId} onChange={set("accountId")}>
              {accounts.data.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {links && (
          <div role="note" className="alert alert-info alert-soft flex flex-wrap justify-between gap-2 text-sm">
            <span>Vai junto: {links}</span>
            <button
              type="button"
              className="btn-ghost btn-xs"
              onClick={() => {
                setForm({ ...form, activityId: "", grantId: "" });
                setThirdParty(false);
              }}
            >
              Tirar tudo
            </button>
          </div>
        )}
        {/* Abre quando há atividade ou verba escolhida, para nada ser lançado com um vínculo fora de vista. */}
        <details
          className="collapse collapse-arrow border border-base-300"
          open={!!(form.activityId || form.grantId || thirdParty) || undefined}
        >
          <summary className="collapse-title font-semibold">Mais detalhes (opcional)</summary>
          <div className="collapse-content grid gap-3">
            <Field id="quick-person" label="Pessoa">
              <select value={form.personId} onChange={set("personId")}>
                {selectedValue}
                <option value="">Nenhuma</option>
                {personOptions
                  .filter((o) => o.value)
                  .map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
              </select>
            </Field>
            <Field id="quick-activity" label="Atividade">
              <select value={form.activityId} onChange={set("activityId")}>
                {selectedValue}
                <option value="">Nenhuma</option>
                {activityOptions
                  .filter((o) => o.value)
                  .map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
              </select>
            </Field>
            <Field id="quick-grant" label="Verba do Conselho">
              <select value={form.grantId} onChange={set("grantId")}>
                {selectedValue}
                <option value="">Nenhuma</option>
                {grantOptions
                  .filter((o) => o.value)
                  .map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
              </select>
            </Field>
            <label className="mt-0 flex items-start gap-2 font-normal">
              <input
                type="checkbox"
                className="checkbox checkbox-sm mt-0.5"
                checked={thirdParty}
                onChange={(e) => setThirdParty(e.target.checked)}
              />
              <span>
                Dinheiro de terceiros
                <span className="block text-sm text-base-content/70">
                  Só passa pelo caixa, como doações recolhidas para repassar. Fica fora do resultado da sociedade.
                </span>
              </span>
            </label>
          </div>
        </details>

        {error && (
          <p role="alert" className="alert alert-error alert-soft">
            {error}
          </p>
        )}
        <button type="submit" className="btn-lg btn-block" disabled={create.isPending}>
          {create.isPending ? "Lançando…" : direction === "in" ? "Lançar entrada" : "Lançar saída"}
        </button>
      </div>
    </form>,
  );
}
