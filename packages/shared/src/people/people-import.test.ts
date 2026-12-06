import { expect, test } from "bun:test";
import { parseCsv } from "../csv";
import { importTemplate, nameKey, readPeopleTable } from "./people-import";

test("parseCsv detects ';' from Excel and handles quotes and line breaks", () => {
  expect(parseCsv('nome;obs\r\n"Silva; Maria";"disse ""oi""\nok"\r\n\r\n')).toEqual([
    ["nome", "obs"],
    ["Silva; Maria", 'disse "oi"\nok'],
  ]);
  expect(parseCsv("﻿a,b\n1,2")).toEqual([
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("reads the template and maps Portuguese values to the system's", () => {
  const { rows, missingColumns } = readPeopleTable(parseCsv(importTemplate));
  expect(missingColumns).toEqual([]);
  expect(rows[0]).toMatchObject({
    errors: [],
    warnings: [],
    person: {
      fullName: "Maria da Silva",
      birthDate: "1999-07-25",
      sex: "female",
      maritalStatus: "single",
      education: "undergraduate",
      membership: { type: "active", date: "2023-07-02" },
    },
  });
});

test("accepts column names as they appear in other sheets and ignores the rest", () => {
  const { rows, ignoredColumns } = readPeopleTable([
    ["Nome completo", "E-mail", "Idade", "Tipo de sócio", "Sócio desde", "Escolaridade", "Estado Civil"],
    ["Hércules Oliveira", "", "27", "Cooperador", "20/02/2021", "Ensino superior incompleto", "solteiro "],
  ]);
  expect(ignoredColumns).toEqual(["Idade"]);
  expect(rows[0]!.person).toMatchObject({
    education: "undergraduate_incomplete",
    maritalStatus: "single",
    membership: { type: "cooperating" },
  });
  expect(rows[0]!.warnings).toEqual([]);
});

test("flags errors per line: member without date, bad type, repeated name", () => {
  const { rows } = readPeopleTable([
    ["nome", "tipo_socio", "socio_desde", "data_nascimento"],
    ["Ana Souza", "Ativo", "", "31/02/2000"],
    ["Bruno Lima", "Diretor", "", ""],
    ["ana  souza", "", "", ""],
    ["Visitante Teste", "", "", ""],
  ]);
  expect(rows.map((r) => r.errors.length > 0)).toEqual([true, true, true, false]);
  expect(rows[0]!.warnings[0]).toContain("31/02/2000");
  expect(rows[2]!.errors[0]).toBe("Nome repetido no arquivo (linha 2)");
  expect(rows[3]!.person.membership).toBeUndefined();
});

test("skips title rows above the header and keeps spreadsheet line numbers", () => {
  const { rows, missingColumns } = readPeopleTable([
    ["Quadro Societário UMP 2026", "", ""],
    ["Nome", "Tipo de sócio", "Sócio desde"],
    ["Ana Souza", "Ativo", "02/07/2023"],
  ]);
  expect(missingColumns).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.line).toBe(3);
});

test("without a name column nothing is read", () => {
  expect(readPeopleTable([["email"], ["x@y.com"]]).missingColumns).toEqual(["nome"]);
});

test("nameKey ignores accents, case and extra spaces", () => {
  expect(nameKey("  Débora   SANTANA ")).toBe(nameKey("debora santana"));
});

test("reads the form fields: children, church data, officer and donor registries", () => {
  const { rows } = readPeopleTable([
    ["Nome", "Tem filhos", "Profissão", "Cargo na UMP", "Oficial", "Doador"],
    ["Ana Souza", "2", "Enfermeira", "Tesoureira", "Diácono", "Sangue e medula"],
    ["Bruno Lima", "não", "", "", "", "não"],
    ["Carla Dias", "talvez", "", "", "", "rim"],
  ]);
  expect(rows[0]!.person).toMatchObject({
    hasChildren: true,
    childrenCount: 2,
    profession: "Enfermeira",
    umpRole: "Tesoureira",
    churchOfficer: "deacon",
    registeredDonor: ["blood", "marrow"],
  });
  expect(rows[1]!.person).toMatchObject({ hasChildren: false, childrenCount: 0, registeredDonor: [] });
  expect(rows[2]!.warnings).toHaveLength(2);
  expect(rows[2]!.errors).toEqual([]);
});
