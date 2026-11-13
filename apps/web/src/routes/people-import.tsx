import { importColumns, importTemplate, membershipTypeLabels, nameKey, parseCsv, readPeopleTable, type ImportRow } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { api, apiError } from "../api";
import { formatDate } from "./people";

// Excel costuma salvar CSV em Windows-1252; se o UTF-8 vier com caracteres quebrados, tenta de novo.
async function readText(file: File) {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buffer);
  return utf8.includes("�") ? new TextDecoder("windows-1252").decode(buffer) : utf8;
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(["﻿" + importTemplate], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "modelo-importacao-pessoas.csv" });
  a.click();
  URL.revokeObjectURL(url);
}

type Parsed = { fileName: string; rows: ImportRow[]; missingColumns: string[]; ignoredColumns: string[] };

export function PeopleImportPage() {
  const { orgId } = useParams({ from: "/authed/orgs/$orgId/people/import" });
  const queryClient = useQueryClient();
  const [parsed, setParsed] = useState<Parsed | null>(null);

  const people = useQuery({
    queryKey: ["orgs", orgId, "people"],
    queryFn: async () => {
      const res = await api.orgs[":orgId"].people.$get({ param: { orgId } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
  });
  const existing = new Set((people.data ?? []).map((p) => nameKey(p.fullName)));

  const run = useMutation({
    mutationFn: async (rows: ImportRow[]) => {
      const res = await api.orgs[":orgId"].people.import.$post({ param: { orgId }, json: { people: rows.map((r) => r.person) } });
      if (!res.ok) throw await apiError(res);
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["orgs", orgId, "people"] }),
  });

  const status = (r: ImportRow) => (r.errors.length ? "error" : existing.has(nameKey(r.person.fullName)) ? "exists" : "ok");
  const toImport = parsed?.rows.filter((r) => status(r) === "ok") ?? [];
  const count = (s: string) => parsed?.rows.filter((r) => status(r) === s).length ?? 0;

  return (
    <main className="min-w-0">
      <p><Link to="/orgs/$orgId/people" params={{ orgId }}>← Pessoas e sócios</Link></p>
      <h1>Importar pessoas</h1>

      <ol className="mb-4 max-w-2xl list-decimal space-y-2 pl-5">
        <li>
          <button type="button" onClick={downloadTemplate}>Baixar planilha modelo</button>{" "}
          <span className="text-sm text-zinc-600">(colunas: {importColumns.join(", ")})</span>
        </li>
        <li>
          Preencha o modelo, ou use a sua planilha de sócios: as colunas são reconhecidas mesmo com nomes parecidos (ex.: "Nome completo", "Tipo de sócio"). No
          Google Sheets, salve com <em>Arquivo › Fazer download › CSV</em>.
        </li>
        <li>
          <label htmlFor="import-file" className="mr-2">Escolha o arquivo CSV</label>
          <input
            id="import-file"
            type="file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              run.reset();
              setParsed({ fileName: file.name, ...readPeopleTable(parseCsv(await readText(file))) });
            }}
          />
        </li>
      </ol>

      {parsed && parsed.missingColumns.length > 0 && (
        <p role="alert">O arquivo {parsed.fileName} não tem a coluna "nome". Confira se a primeira linha é o cabeçalho.</p>
      )}

      {parsed && parsed.missingColumns.length === 0 && !run.isSuccess && (
        <section aria-labelledby="preview-title">
          <h2 id="preview-title">Prévia de {parsed.fileName}</h2>
          <p>
            <strong>{count("ok")}</strong> para importar · <strong>{count("exists")}</strong> já cadastradas (serão puladas) ·{" "}
            <strong>{count("error")}</strong> com erro (ficam de fora)
          </p>
          {parsed.ignoredColumns.length > 0 && (
            <p className="text-sm text-zinc-600">Colunas ignoradas: {parsed.ignoredColumns.join(", ")}.</p>
          )}
          <div className="relative my-3 overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left text-sm [&_td]:border-b [&_td]:border-zinc-200 [&_td]:px-2 [&_td]:py-1 [&_td]:align-top [&_th]:border-b [&_th]:border-zinc-300 [&_th]:px-2 [&_th]:py-1">
              <thead>
                <tr>
                  <th scope="col">Linha</th>
                  <th scope="col">Nome</th>
                  <th scope="col">Vínculo</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {parsed.rows.map((r) => {
                  const s = status(r);
                  return (
                    <tr key={r.line} className={s === "error" ? "bg-red-50" : s === "exists" ? "text-zinc-500" : undefined}>
                      <td>{r.line}</td>
                      <td>{r.person.fullName || "—"}</td>
                      <td>{r.person.membership ? `${membershipTypeLabels[r.person.membership.type]} desde ${formatDate(r.person.membership.date)}` : "Não sócio"}</td>
                      <td>
                        {s === "error" && <span className="text-red-700">{r.errors.join("; ")}</span>}
                        {s === "exists" && "Já cadastrada"}
                        {s === "ok" && "OK"}
                        {r.warnings.length > 0 && <span className="block text-amber-800">{r.warnings.join("; ")}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button type="button" disabled={toImport.length === 0 || run.isPending} onClick={() => run.mutate(toImport)}>
            {run.isPending ? "Importando…" : `Importar ${toImport.length} ${toImport.length === 1 ? "pessoa" : "pessoas"}`}
          </button>
          {run.isError && <p role="alert">{run.error.message}</p>}
        </section>
      )}

      {run.isSuccess && (
        <section role="status">
          <h2>Importação concluída</h2>
          <p>
            {run.data.created.length} {run.data.created.length === 1 ? "pessoa importada" : "pessoas importadas"}
            {run.data.skipped.length > 0 && `; ${run.data.skipped.length} já estavam cadastradas`}.
          </p>
          <p>
            Confira em <Link to="/orgs/$orgId/people" params={{ orgId }}>Pessoas e sócios</Link>. Dados como data de nascimento podem ser completados na ficha de
            cada pessoa.
          </p>
        </section>
      )}
    </main>
  );
}
