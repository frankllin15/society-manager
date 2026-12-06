import {
  formatDate,
  type ImportRow,
  importColumns,
  importTemplate,
  membershipTypeLabels,
  nameKey,
  parseCsv,
  readPeopleTable,
} from "@sm/shared";
import { useMutation } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { useState } from "react";
import { api, ok } from "../app/api";
import { usePeople } from "../app/queries";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { PageHeader } from "../components/PageHeader";

// Excel costuma salvar CSV em Windows-1252; se o UTF-8 vier com caracteres quebrados, tenta de novo.
async function readText(file: File) {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buffer);
  return utf8.includes("�") ? new TextDecoder("windows-1252").decode(buffer) : utf8;
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([`﻿${importTemplate}`], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "modelo-importacao-pessoas.csv" });
  a.click();
  URL.revokeObjectURL(url);
}

type Parsed = { fileName: string; rows: ImportRow[]; missingColumns: string[]; ignoredColumns: string[] };

export function PeopleImportPage() {
  const { orgId } = useParams({ from: "/authed/sociedades/$orgId/pessoas/importar" });
  const [parsed, setParsed] = useState<Parsed | null>(null);

  const people = usePeople(orgId);
  const existing = new Set((people.data ?? []).map((p) => nameKey(p.fullName)));

  const run = useMutation({
    mutationFn: async (rows: ImportRow[]) => {
      return ok(
        api.orgs[":orgId"].people.import.$post({ param: { orgId }, json: { people: rows.map((r) => r.person) } }),
      );
    },
  });

  const status = (r: ImportRow) =>
    r.errors.length ? "error" : existing.has(nameKey(r.person.fullName)) ? "exists" : "ok";
  const toImport = parsed?.rows.filter((r) => status(r) === "ok") ?? [];
  const count = (s: string) => parsed?.rows.filter((r) => status(r) === s).length ?? 0;

  return (
    <main>
      <Breadcrumbs
        parent={
          <Link to="/sociedades/$orgId/pessoas" params={{ orgId }}>
            Pessoas
          </Link>
        }
        current="Importar planilha"
      />
      <PageHeader
        title="Importar pessoas"
        description="Cadastre de uma vez as pessoas de uma planilha (CSV). Antes de importar, você confere linha por linha."
      />

      <div className="grid gap-6">
        {/* Cartões numerados, e não o "steps" do daisyUI: ele centraliza o número na altura do bloco e iguala a altura dos passos, o que desalinha passos com texto longo. */}
        <ol className="grid gap-4 lg:grid-cols-3">
          <li className="card card-border bg-base-100">
            <div className="card-body items-start gap-2">
              <h2 className="card-title mt-0">
                <span className="badge badge-primary">1</span> Prepare a planilha
              </h2>
              <p>
                Preencha o modelo, ou use a sua planilha de sócios: as colunas são reconhecidas mesmo com nomes
                parecidos (ex.: "Nome completo", "Tipo de sócio"). No Google Sheets, salve com{" "}
                <em>Arquivo › Fazer download › CSV</em>.
              </p>
              <button type="button" onClick={downloadTemplate}>
                Baixar planilha modelo
              </button>
              <p className="text-sm text-base-content/70">Colunas: {importColumns.join(", ")}</p>
            </div>
          </li>
          <li className="card card-border bg-base-100">
            <div className="card-body gap-2">
              <h2 className="card-title mt-0">
                <span className="badge badge-primary">2</span> Escolha o arquivo
              </h2>
              <label htmlFor="import-file" className="mt-0">
                Arquivo CSV
              </label>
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
          <li className="card card-border bg-base-100">
            <div className="card-body gap-2">
              <h2 className="card-title mt-0">
                <span className={`badge ${parsed ? "badge-primary" : "badge-ghost"}`}>3</span> Confira e importe
              </h2>
              <p className="text-sm text-base-content/70">A prévia aparece abaixo depois de escolher o arquivo.</p>
            </div>
          </li>
        </ol>

        {parsed && parsed.missingColumns.length > 0 && (
          <p role="alert" className="alert alert-error alert-soft">
            O arquivo {parsed.fileName} não tem a coluna "nome". Confira se a primeira linha é o cabeçalho.
          </p>
        )}

        {parsed && parsed.missingColumns.length === 0 && !run.isSuccess && (
          <section aria-labelledby="preview-title" className="grid gap-3">
            <h2 id="preview-title" className="mt-0">
              Prévia de {parsed.fileName}
            </h2>
            <p>
              <strong>{count("ok")}</strong> para importar · <strong>{count("exists")}</strong> já cadastradas (completa
              só o que estiver em branco e arrola quem ainda não é sócio) · <strong>{count("error")}</strong> com erro
              (ficam de fora)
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
                      <tr
                        key={r.line}
                        className={s === "error" ? "bg-error/10" : s === "exists" ? "text-base-content/70" : undefined}
                      >
                        <td>{r.line}</td>
                        <td>{r.person.fullName || "—"}</td>
                        <td>
                          {r.person.membership
                            ? `${membershipTypeLabels[r.person.membership.type]} desde ${formatDate(r.person.membership.date)}`
                            : "Não sócio"}
                        </td>
                        <td>
                          {s === "error" && <span className="text-error">{r.errors.join("; ")}</span>}
                          {s === "exists" && "Já cadastrada"}
                          {s === "ok" && "OK"}
                          {r.warnings.length > 0 && (
                            <span className="block text-warning-content">{r.warnings.join("; ")}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {run.isError && (
              <p role="alert" className="alert alert-error alert-soft">
                {run.error.message}
              </p>
            )}
            <div>
              <button
                type="button"
                className="btn-primary"
                disabled={toImport.length === 0 || run.isPending}
                onClick={() => run.mutate(toImport)}
              >
                <Upload aria-hidden className="size-4" />
                {run.isPending
                  ? "Importando…"
                  : `Importar ${toImport.length} ${toImport.length === 1 ? "pessoa" : "pessoas"}`}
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
                {run.data.updated.length > 0 && `; ${run.data.updated.length} já cadastradas foram completadas`}
                {run.data.skipped.length > 0 &&
                  `; ${run.data.skipped.length} já estavam cadastradas, sem nada a completar`}
                .
              </p>
              <p>
                Confira em{" "}
                <Link to="/sociedades/$orgId/pessoas" params={{ orgId }}>
                  Pessoas e sócios
                </Link>
                . Dados como data de nascimento podem ser completados na ficha de cada pessoa.
              </p>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
