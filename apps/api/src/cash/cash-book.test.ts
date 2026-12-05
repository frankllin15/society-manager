import { afterAll, beforeAll, expect, test } from "bun:test";
import { createFixture } from "../platform/test-fixture";
import { cashBook } from "./cash-book";

const f = createFixture();
let org = "";
let other = "";
let bank = "";
let cash = "";

beforeAll(async () => {
  org = await f.org("Org caixa");
  other = await f.org("Outra");
  bank = (await f.account(org)).id;
  cash = (await f.account(org, { name: "Espécie", kind: "cash" })).id;
  await f.yearParams(org, 2024, { openingBalance: 50_000 });
  const transferId = crypto.randomUUID();
  await f.entries(org, [
    { date: "2024-01-10", category: "donation", amount: 10_000, accountId: bank },
    { date: "2024-02-05", category: "purchase", amount: 3_000, accountId: bank },
    { date: "2024-02-06", category: "donation", amount: 2_000, accountId: bank, thirdParty: true },
    { date: "2024-03-01", category: "transfer_out", amount: 4_000, accountId: bank, transferId },
    { date: "2024-03-01", category: "transfer_in", amount: 4_000, accountId: cash, transferId },
    { date: "2024-04-01", category: "purchase", amount: 9_999, accountId: bank, deletedAt: new Date() },
    { date: "2024-11-20", category: "purchase", amount: 1_000, accountId: bank },
    { date: "2023-12-31", category: "donation", amount: 7_777, accountId: bank },
  ]);
  await f.entry(other, { date: "2024-01-10", amount: 5_555 });
});
afterAll(() => f.cleanup());

test("the Saldo counts every live entry of the year up to the Data de corte, after the Saldo inicial", async () => {
  const book = await cashBook(org, { year: 2024, until: "2024-06-30" });
  expect(book.opening).toBe(50_000);
  expect(book.openingSet).toBe(true);
  // Fora: o excluído, o de novembro (depois da data de corte), o de 2023 e o da outra Sociedade.
  expect(book.rows.map((r) => r.date)).toEqual(["2024-01-10", "2024-02-05", "2024-02-06", "2024-03-01", "2024-03-01"]);
  expect(book.rows.map((r) => r.balance)).toEqual([60_000, 57_000, 59_000, expect.any(Number), 59_000]);
  expect(book.balance).toBe(59_000);
});

test("transfers and Dinheiro de terceiros move the Saldo but stay out of the Resultado", async () => {
  const { summary } = await cashBook(org, { year: 2024, until: "2024-06-30" });
  expect(summary).toMatchObject({
    income: 10_000,
    expense: 3_000,
    result: 7_000,
    thirdParty: { income: 2_000, expense: 0 },
    closing: 59_000,
  });
});

test("without the Parâmetros do ano the Saldo inicial is zero and flagged as missing", async () => {
  const book = await cashBook(org, { year: 2023 });
  expect(book).toMatchObject({ opening: 0, openingSet: false, until: "2023-12-31", balance: 7_777 });
});
