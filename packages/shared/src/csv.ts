/**
 * Lê CSV exportado do Google Sheets ou do Excel. O separador é detectado pela primeira linha
 * (Excel em português usa ";"). Aceita aspas, aspas duplicadas e quebra de linha dentro de aspas.
 */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.slice(0, clean.indexOf("\n") === -1 ? undefined : clean.indexOf("\n"));
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

// Linha CSV com ";" (Excel em pt-BR). Campos que começam com = + - @ ganham ' na frente para o Excel não executar fórmula.
export const csvLine = (fields: unknown[]) =>
  fields
    .map((f) => {
      let s = String(f ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    })
    .join(";");
