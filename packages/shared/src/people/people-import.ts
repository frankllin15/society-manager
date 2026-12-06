import { fold } from "../format";
import type { DonorRegistry, MembershipType, PersonInput } from "./schemas";
import { personSchema } from "./schemas";

/** Colunas do modelo de importação, na ordem em que aparecem no arquivo de exemplo. */
export const importColumns = [
  "nome",
  "email",
  "telefone",
  "data_nascimento",
  "sexo",
  "estado_civil",
  "escolaridade",
  "tipo_socio",
  "socio_desde",
  "filhos",
  "profissao",
  "igreja",
  "cargo_igreja",
  "cargo_ump",
  "oficial",
  "doador",
] as const;
type Column = (typeof importColumns)[number];

// Nomes alternativos de coluna (já sem acento, em minúsculas e com "_").
const aliases: Record<string, Column> = {
  nome: "nome",
  nome_completo: "nome",
  email: "email",
  e_mail: "email",
  telefone: "telefone",
  celular: "telefone",
  whatsapp: "telefone",
  data_nascimento: "data_nascimento",
  data_de_nascimento: "data_nascimento",
  nascimento: "data_nascimento",
  sexo: "sexo",
  genero: "sexo",
  estado_civil: "estado_civil",
  escolaridade: "escolaridade",
  tipo_socio: "tipo_socio",
  tipo_de_socio: "tipo_socio",
  tipo: "tipo_socio",
  socio_desde: "socio_desde",
  data_de_arrolamento: "socio_desde",
  arrolamento: "socio_desde",
  filhos: "filhos",
  tem_filhos: "filhos",
  quantidade_de_filhos: "filhos",
  profissao: "profissao",
  ocupacao: "profissao",
  igreja: "igreja",
  cargo_igreja: "cargo_igreja",
  cargo_na_igreja: "cargo_igreja",
  funcao_na_igreja: "cargo_igreja",
  cargo_ump: "cargo_ump",
  cargo_na_ump: "cargo_ump",
  oficial: "oficial",
  oficialato: "oficial",
  doador: "doador",
  doador_cadastrado: "doador",
};

/** Chave para achar a mesma pessoa escrita de jeitos diferentes ("Débora  Santana" = "debora santana"). */
export const nameKey = (name: string) => fold(name);

function parseDate(text: string): string | null {
  const t = text.trim();
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) ?? t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [d, mo, y] = t.includes("/") ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]];
  const iso = `${y}-${mo!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

function parseSex(v: string) {
  if (/^(f|feminino|mulher)$/.test(v)) return "female" as const;
  if (/^(m|masculino|homem)$/.test(v)) return "male" as const;
  return undefined;
}

function parseMarital(v: string) {
  if (v.startsWith("solteir")) return "single" as const;
  if (v.startsWith("casad")) return "married" as const;
  if (v.startsWith("divorciad") || v.startsWith("separad")) return "divorced" as const;
  if (v.startsWith("viuv")) return "widowed" as const;
  return undefined;
}

// Guarda o nível como informado; a estatística do relatório agrupa nas faixas da Federação.
function parseEducation(v: string): { value?: PersonInput["education"]; note?: string } {
  const incomplete = /incomplet|andamento|cursando/.test(v);
  if (/pos.?doutorad/.test(v)) return { value: "postdoc" };
  if (/doutorad/.test(v)) return { value: "doctorate" };
  if (/mestrad/.test(v)) return { value: "masters" };
  if (/pos|especializ|mba/.test(v)) return { value: "postgraduate" };
  if (/superior|graduac|graduad|faculdade/.test(v))
    return { value: incomplete ? "undergraduate_incomplete" : "undergraduate" };
  if (/tecnic/.test(v)) return { value: "technical" };
  if (/medio/.test(v)) return { value: incomplete ? "high_school_incomplete" : "high_school" };
  if (/fundamental/.test(v)) return { value: incomplete ? "elementary_incomplete" : "elementary" };
  return {};
}

// "Sim", "Não" ou a quantidade de filhos.
function parseChildren(v: string): { hasChildren: boolean; childrenCount: number | null } | undefined {
  if (/^\d{1,2}$/.test(v)) return { hasChildren: Number(v) > 0, childrenCount: Number(v) };
  if (/^(s|sim)$/.test(v)) return { hasChildren: true, childrenCount: null };
  if (/^(n|nao)$/.test(v)) return { hasChildren: false, childrenCount: 0 };
  return undefined;
}

function parseOfficer(v: string) {
  if (v.startsWith("presbiter")) return "elder" as const;
  if (v.startsWith("diacon")) return "deacon" as const;
  return undefined;
}

// "Sangue, medula" → ["blood", "marrow"]; "Não" fica vazio.
function parseDonor(v: string): DonorRegistry[] | undefined {
  if (/^(n|nao)$/.test(v)) return [];
  const found = new Set<DonorRegistry>();
  for (const part of v
    .split(/[,;/]|\se\s/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    if (part.startsWith("sangue")) found.add("blood");
    else if (part.startsWith("medula")) found.add("marrow");
    else if (part.startsWith("orgao")) found.add("organs");
    else return undefined;
  }
  return found.size ? [...found] : undefined;
}

function parseMembershipType(v: string): MembershipType | null | undefined {
  if (v === "") return null;
  if (v.startsWith("ativ")) return "active";
  if (v.startsWith("cooperador")) return "cooperating";
  return undefined;
}

export interface ImportRow {
  /** Linha no arquivo (cabeçalho é a linha 1). */
  line: number;
  person: PersonInput & { membership?: { type: MembershipType; date: string } };
  errors: string[];
  warnings: string[];
}

/** Converte a tabela lida do CSV nas pessoas a importar, com erros e avisos por linha. */
export function readPeopleTable(table: string[][]): {
  rows: ImportRow[];
  missingColumns: string[];
  ignoredColumns: string[];
} {
  const columnKey = (h: string) =>
    aliases[
      fold(h)
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "")
    ];
  // Planilhas costumam ter linhas de título antes do cabeçalho: usa a primeira (entre as 10 primeiras) com a coluna "nome".
  const headerIndex = table.slice(0, 10).findIndex((r) => r.some((h) => columnKey(h) === "nome"));
  if (headerIndex === -1) return { rows: [], missingColumns: ["nome"], ignoredColumns: [] };
  const header = table[headerIndex]!;
  const body = table.slice(headerIndex + 1);

  const columnOf = new Map<Column, number>();
  const ignoredColumns: string[] = [];
  header.forEach((h, i) => {
    const key = columnKey(h);
    if (key && !columnOf.has(key)) columnOf.set(key, i);
    else if (h.trim()) ignoredColumns.push(h.trim());
  });

  const seen = new Map<string, number>();
  const rows = body.map((cells, index): ImportRow => {
    // Linha como aparece na planilha (contando título e cabeçalho), para a pessoa achar e corrigir.
    const line = headerIndex + index + 2;
    const raw = (c: Column) => (columnOf.has(c) ? (cells[columnOf.get(c)!] ?? "").trim() : "");
    const errors: string[] = [];
    const warnings: string[] = [];
    const optional = <T>(column: Column, label: string, parse: (v: string) => T | undefined): T | null => {
      const text = raw(column);
      if (!text) return null;
      const value = parse(fold(text));
      if (value === undefined) warnings.push(`${label} "${text}" não reconhecido; ficou em branco`);
      return value ?? null;
    };

    const birthText = raw("data_nascimento");
    const birthDate = birthText ? parseDate(birthText) : null;
    if (birthText && !birthDate) warnings.push(`Data de nascimento "${birthText}" inválida; use dd/mm/aaaa`);

    const educationText = raw("escolaridade");
    const education = educationText ? parseEducation(fold(educationText)) : {};
    if (educationText && !education.value)
      warnings.push(`Escolaridade "${educationText}" não reconhecida; ficou em branco`);
    if (education.note) warnings.push(`Escolaridade: ${education.note}`);

    const person: ImportRow["person"] = {
      fullName: raw("nome"),
      email: raw("email") || null,
      phone: raw("telefone") || null,
      birthDate,
      sex: optional("sexo", "Sexo", parseSex),
      maritalStatus: optional("estado_civil", "Estado civil", parseMarital),
      education: education.value ?? null,
      ...(optional("filhos", "Filhos", parseChildren) ?? {}),
      profession: raw("profissao") || null,
      church: raw("igreja") || null,
      churchRole: raw("cargo_igreja") || null,
      umpRole: raw("cargo_ump") || null,
      churchOfficer: optional("oficial", "Oficial", parseOfficer),
      ...(raw("doador") ? { registeredDonor: optional("doador", "Doador", parseDonor) ?? [] } : {}),
    };

    const typeText = raw("tipo_socio");
    const type = parseMembershipType(fold(typeText));
    if (type === undefined)
      errors.push(`Tipo de sócio "${typeText}" inválido; use Ativo, Cooperador ou deixe em branco`);
    if (type) {
      const since = parseDate(raw("socio_desde"));
      if (since) person.membership = { type, date: since };
      else
        errors.push(
          raw("socio_desde") ? `"Sócio desde" inválido; use dd/mm/aaaa` : `Informe "sócio desde" para quem é sócio`,
        );
    }

    const parsed = personSchema.safeParse(person);
    if (!parsed.success) errors.push(...parsed.error.issues.map((i) => i.message));

    const key = nameKey(person.fullName);
    if (key && seen.has(key)) errors.push(`Nome repetido no arquivo (linha ${seen.get(key)})`);
    else if (key) seen.set(key, line);

    return { line, person, errors, warnings };
  });
  return { rows, missingColumns: [], ignoredColumns };
}

/** Conteúdo do arquivo modelo, com uma linha de exemplo. */
export const importTemplate = `${importColumns.join(";")}\nMaria da Silva;maria@email.com;(84) 99999-0000;25/07/1999;Feminino;Solteira;Graduação;Ativo;02/07/2023;Não;Estudante;Igreja Presbiteriana de Natal;Professora da EBD;Secretária de música;;Sangue\n`;
