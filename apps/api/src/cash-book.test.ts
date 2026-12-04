import { schema } from "@sm/db";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "./db";
import { cashBook } from "./cash-book";
import { createFixture } from "./test-fixture";

const f = createFixture();
let org = "";
let other = "";
let bank = "";
let cash = "";

beforeAll(async () => {
  org = await f.org("Org caixa");
  other = await f.org("Outra");
  const [b, c, o] = await db
    .insert(schema.accounts)
    .values([
      { organizationId: org, name: "Banco", kind: "bank" },
      { organizationId: org, name: "Espécie", kind: "cash" },
      { organizationId: other, name: "Banco", kind: "bank" },
    ])
    .returning();
  bank = b!.id;
  cash = c!.id;
  await db.insert(schema.socialYears).values({ organizationId: org, year: 2024, monthlyFee: 1_000, minimumWage: 151_800, duesRateBps: 200, openingBalance: 50_000 });
  const transferId = crypto.randomUUID();
  const entry = (date: string, category: string, direction: "in" | "out", amount: number, more = {}) => ({ organizationId: org, accountId: bank, date, description: category, category: category as "donation", direction, amount, ...more });
  await db.insert(schema.entries).values([
    entry("2024-01-10", "donation", "in", 10_000),
    entry("2024-02-05", "purchase", "out", 3_000),
    entry("2024-02-06", "donation", "in", 2_000, { thirdParty: true }),
    entry("2024-03-01", "transfer_out", "out", 4_000, { transferId }),
    entry("2024-03-01", "transfer_in", "in", 4_000, { accountId: cash, transferId }),
    entry("2024-04-01", "purchase", "out", 9_999, { deletedAt: new Date() }),
    entry("2024-11-20", "purchase", "out", 1_000),
    entry("2023-12-31", "donation", "in", 7_777),
    { ...entry("2024-01-10", "donation", "in", 5_555), organizationId: other, accountId: o!.id },
  ]);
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
  expect(summary).toMatchObject({ income: 10_000, expense: 3_000, result: 7_000, thirdParty: { income: 2_000, expense: 0 }, closing: 59_000 });
});

test("without the Parâmetros do ano the Saldo inicial is zero and flagged as missing", async () => {
  const book = await cashBook(org, { year: 2023 });
  expect(book).toMatchObject({ opening: 0, openingSet: false, until: "2023-12-31", balance: 7_777 });
});
