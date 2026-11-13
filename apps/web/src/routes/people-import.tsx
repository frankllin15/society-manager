import { importColumns, importTemplate, membershipTypeLabels, nameKey, parseCsv, readPeopleTable, type ImportRow } from "@sm/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { Upload } from "lucide-react";
import { api, apiError } from "../api";
import { PageHeader } from "../components/PageHeader";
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
    <main>
      <div className="breadcrumbs mb-2 py-0 text-sm">
        <ul>
          <li><Link to="/orgs/$orgId/people" params={{ orgId }}>Pessoas</Link></li>
          <li>Importar planilha</li>
        </ul>
      </div>
      <PageHeader title="Importar pessoas" description="Cadastre de uma vez as pessoas de uma planilha (CSV). Antes de importar, você confere linha por linha." />

      <div className="grid gap-6">
      <ul className="steps steps-vertical">
        <li className="step step-primary">
          <div className="grid justify-items-start gap-2 py-2 text-left">
            <strong>Prepare a planilha</strong>
            <span>
              Preencha o modelo, ou use a sua planilha de sócios: as colunas são reconhecidas mesmo com nomes parecidos (ex.: "Nome completo", "Tipo de sócio"). No
              Google Sheets, salve com <em>Arquivo › Fazer download › CSV</em>.
            </span>
            <button type="button" onClick={downloadTemplate}>Baixar planilha modelo</button>
            <span className="text-sm text-base-content/70">Colunas: {importColumns.join(", ")}</span>
          </div>
        </li>
        <li className="step step-primary">
          <div className="grid w-full max-w-md justify-items-start gap-1 py-2 text-left">
            <label htmlFor="import-file" className="mt-0">Escolha o arquivo CSV</label>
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
          </div>
        </li>
        <li className={`step ${parsed ? "step-primary" : ""}`}>
          <div className="py-2 text-left">
            <strong>Confira e importe</strong>
            <span className="block text-sm text-base-content/70">A prévia aparece abaixo depois de escolher o arquivo.</span>
          </div>
        </li>
      </ul>

      {parsed && parsed.missingColumns.length > 0 && (
        <p role="alert" className="alert alert-error alert-soft">O arquivo {parsed.fileName} não tem a coluna "nome". Confira se a primeira linha é o cabeçalho.</p>
      )}

      {parsed && parsed.missingColumns.length === 0 && !run.isSuccess && (
        <section aria-labelledby="preview-title" className="grid gap-3">
          <h2 id="preview-title" className="mt-0">Prévia de {parsed.fileName}</h2>
          <p>
            <strong>{count("ok")}</strong> para importar · <strong>{count("exists")}</strong> já cadastradas (serão puladas) ·{" "}
            <strong>{count("error")}</strong> com erro (ficam de fora)
          </p>
          {parsed.ignoredColumns.length > 0 && (
            <p className="text-sm text-base-content/70">Colunas ignoradas: {parsed.ignoredColumns.join(", ")}.</p>
          )}
          <div className="relative overflow-x-auto rounded-box border border-base-300 bg-base-100">
            <table className="table table-sm min-w-[48rem] [&_td]:align-top">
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
                    <tr key={r.line} className={s === "error" ? "bg-error/10" : s === "exists" ? "text-base-content/70" : undefined}>
                      <td>{r.line}</td>
                      <td>{r.person.fullName || "—"}</td>
                      <td>{r.person.membership ? `${membershipTypeLabels[r.person.membership.type]} desde ${formatDate(r.person.membership.date)}` : "Não sócio"}</td>
                      <td>
                        {s === "error" && <span className="text-error">{r.errors.join("; ")}</span>}
                        {s === "exists" && "Já cadastrada"}
                        {s === "ok" && "OK"}
                        {r.warnings.length > 0 && <span className="block text-warning-content">{r.warnings.join("; ")}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {run.isError && <p role="alert" className="alert alert-error alert-soft">{run.error.message}</p>}
          <div>
            <button type="button" className="btn-primary" disabled={toImport.length === 0 || run.isPending} onClick={() => run.mutate(toImport)}>
              <Upload aria-hidden className="size-4" />
              {run.isPending ? "Importando…" : `Importar ${toImport.length} ${toImport.length === 1 ? "pessoa" : "pessoas"}`}
            </button>
          </div>
        </section>
      )}

      {run.isSuccess && (
        <section role="status" className="alert alert-success alert-soft">
          <div>
          <h2 className="mt-0">Importação concluída</h2>
          <p>
            {run.data.created.length} {run.data.created.length === 1 ? "pessoa importada" : "pessoas importadas"}
            {run.data.skipped.length > 0 && `; ${run.data.skipped.length} já estavam cadastradas`}.
          </p>
          <p>
            Confira em <Link to="/orgs/$orgId/people" params={{ orgId }}>Pessoas e sócios</Link>. Dados como data de nascimento podem ser completados na ficha de
            cada pessoa.
          </p>
          </div>
        </section>
      )}
      </div>
    </main>
  );
}
