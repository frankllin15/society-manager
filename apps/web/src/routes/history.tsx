import {
  auditActionLabels,
  auditChanges,
  auditEntityLabels,
  auditSubject,
  educationLabels,
  feeModelLabels,
  formatBRL,
  formatPercent,
  maritalStatusLabels,
  membershipTypeLabels,
  roleLabels,
  sexLabels,
  transactionCategories,
} from "@sm/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState } from "react";
import { api, apiError } from "../api";
import { formatDate } from "./people";

const fieldLabels: Record<string, string> = {
  amount: "Valor",
  date: "Data",
  description: "Descrição",
  category: "Categoria",
  accountId: "Conta",
  personId: "Pessoa",
  activityId: "Atividade",
  grantId: "Verba",
  thirdParty: "Terceiros",
  deletedAt: "Excluído em",
  direction: "Entrada/saída",
  fullName: "Nome",
  email: "E-mail",
  phone: "Telefone",
  birthDate: "Nascimento",
  sex: "Sexo",
  maritalStatus: "Estado civil",
  education: "Escolaridade",
  hasChildren: "Tem filhos",
  disability: "Deficiência",
  type: "Tipo de sócio",
  enrolledAt: "Início do vínculo",
  leftAt: "Fim do vínculo",
  monthlyFee: "Mensalidade",
  minimumWage: "Salário mínimo",
  duesRateBps: "% da ACI",
  openingBalance: "Saldo inicial",
  feeModel: "Contribuição",
  title: "Nome",
  startDate: "Data",
  endDate: "Até",
  location: "Local",
  emphasis: "Ênfase",
  partners: "Em conjunto com",
  recurring: "Recorrente",
  guestsCount: "Sem cadastro",
  attendees: "Participantes",
  purpose: "Finalidade",
  approvedAmount: "Valor aprovado",
  approvedOn: "Aprovada em",
  notes: "Observações",
  name: "Nome",
  kind: "Tipo de conta",
  role: "Cargo",
  year: "Ano",
  month: "Mês",
  status: "Situação",
  total: "Total",
  memberCount: "Sócios",
  perMember: "Valor por sócio",
  basis: "Base",
  goals: "Alvo estabelecido",
  closing: "Considerações finais",
  fileName: "Arquivo",
  coverages: "Períodos pagos",
  enabled: "Ativo",
};

const money = new Set(["amount", "monthlyFee", "minimumWage", "openingBalance", "approvedAmount", "total", "perMember"]);
const enums: Record<string, Record<string, string>> = {
  category: Object.fromEntries(Object.entries(transactionCategories).map(([k, v]) => [k, v.label])),
  sex: sexLabels,
  maritalStatus: maritalStatusLabels,
  education: educationLabels,
  type: membershipTypeLabels,
  feeModel: feeModelLabels,
  role: roleLabels,
  direction: { in: "Entrada", out: "Saída" },
  kind: { bank: "Conta bancária", cash: "Dinheiro em espécie" },
};

function show(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "vazio";
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (typeof value === "number") {
    if (money.has(field)) return formatBRL(value);
    if (field === "duesRateBps") return `${formatPercent(value)}%`;
    return String(value);
  }
  if (Array.isArray(value)) return `${value.length} ${value.length === 1 ? "item" : "itens"}`;
  if (typeof value === "object") return "detalhes";
  const text = String(value);
  if (enums[field]?.[text]) return enums[field][text];
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return formatDate(text);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return new Date(text).toLocaleString("pt-BR");
  // Ligações a outros registros: o id não diz nada para quem lê.
  if (/^[0-9a-f-]{36}$/.test(text)) return "ligação";
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

export function HistoryPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/history" });
  const [entity, setEntity] = useState("");

  const history = useInfiniteQuery({
    queryKey: ["orgs", orgId, "history", entity],
    initialPageParam: "",
    getNextPageParam: (last: { nextBefore: string | null }) => last.nextBefore ?? undefined,
    queryFn: async ({ pageParam }) => {
      const query = { limit: "50", ...(entity ? { entity } : {}), ...(pageParam ? { before: pageParam } : {}) };
      const res = await api.orgs[":orgId"].history.$get({ param: { orgId }, query });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });

  const rows = history.data?.pages.flatMap((p) => p.rows) ?? [];

  return (
    <main className="min-w-0 max-w-4xl">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="mb-0">Histórico de alterações</h1>
        <label htmlFor="history-entity" className="mt-0">Mostrar</label>
        <select id="history-entity" value={entity} onChange={(e) => setEntity(e.target.value)}>
          <option value="">Tudo</option>
          {Object.entries(auditEntityLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {history.isPending && <p>Carregando…</p>}
      {history.isError && <p role="alert">{history.error.message}</p>}
      {history.data && rows.length === 0 && <p className="mt-4">Nenhuma alteração registrada.</p>}

      <ol className="mt-4 grid gap-2">
        {rows.map((r) => {
          const subject = auditSubject(r.before, r.after);
          // Alteração: tudo o que mudou. Criação e exclusão: os principais campos do registro criado ou excluído.
          const shown =
            r.action === "update"
              ? auditChanges(r.before, r.after)
              : auditChanges(r.action === "delete" ? r.before : null, r.action === "delete" ? null : r.after)
                  .filter((c) => fieldLabels[c.field] && c.field !== "deletedAt")
                  .slice(0, 6);
          return (
            <li key={r.id} className="rounded border border-zinc-200 p-3 text-sm">
              <p>
                <span className="text-zinc-600">{new Date(r.createdAt).toLocaleString("pt-BR")}</span> · <strong>{r.userEmail}</strong>{" "}
                {auditActionLabels[r.action] ?? r.action} <span className="font-semibold">{auditEntityLabels[r.entity] ?? r.entity}</span>
                {subject && <> “{subject}”</>}
              </p>
              {shown.length > 0 && (
                <ul className="mt-1 grid gap-0.5 text-zinc-700">
                  {shown.map((c) => (
                    <li key={c.field}>
                      {fieldLabels[c.field] ?? c.field}:{" "}
                      {r.action === "update" ? (
                        <>
                          <span className="line-through decoration-zinc-400">{show(c.field, c.before)}</span> → <span>{show(c.field, c.after)}</span>
                        </>
                      ) : (
                        show(c.field, r.action === "delete" ? c.before : c.after)
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      {history.hasNextPage && (
        <button type="button" className="mt-4" disabled={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>
          {history.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
        </button>
      )}
    </main>
  );
}
