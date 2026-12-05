import { afterAll, beforeAll, expect, test } from "bun:test";
import { schema } from "@sm/db";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { orgWrite } from "./org-write";
import { createFixture, refusalOf, sourceFiles } from "./test-fixture";

const f = createFixture();
let org = "";
let user = "";

beforeAll(async () => {
  org = await f.org("Org escrita");
  user = await f.user(org, "president");
});
afterAll(() => f.cleanup());

const actor = () => ({ orgId: org, mandate: { userId: user } });

test("the Histórico entry carries the Sociedade and the user of the write", async () => {
  const account = await orgWrite(actor(), async ({ tx, orgId, audit }) => {
    const [row] = await tx
      .insert(schema.accounts)
      .values({ organizationId: orgId, name: "Banco", kind: "bank" })
      .returning();
    await audit({ entity: "account", entityId: row!.id, action: "create", after: row });
    return row!;
  });
  const logs = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, account.id));
  expect(logs).toMatchObject([
    { organizationId: org, userId: user, entity: "account", action: "create", before: null },
  ]);
});

test("own refuses an id from another Sociedade and lets this one's (and empty ones) through", async () => {
  const other = await f.org("Org vizinha");
  const theirs = await f.person(other, "Pessoa de lá");
  const ours = await f.person(org, "Pessoa daqui");
  expect(await refusalOf(orgWrite(actor(), ({ own }) => own(schema.people, [ours.id, null, undefined])))).toBeNull();
  expect(await refusalOf(orgWrite(actor(), ({ own }) => own(schema.people, [ours.id, theirs.id])))).toBe(
    "invalid_reference",
  );
});

test("an error inside the write undoes the change and its Histórico entry", async () => {
  let id = "";
  const write = orgWrite(actor(), async ({ tx, orgId, audit }) => {
    const [row] = await tx
      .insert(schema.accounts)
      .values({ organizationId: orgId, name: "Caixinha", kind: "cash" })
      .returning();
    id = row!.id;
    await audit({ entity: "account", entityId: id, action: "create", after: row });
    throw new Error("recusado");
  });
  await expect(write).rejects.toThrow("recusado");
  expect(await db.select().from(schema.accounts).where(eq(schema.accounts.id, id))).toEqual([]);
  expect(await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, id))).toEqual([]);
});

// Escrita da Diretoria só por orgWrite: transação, Sociedade e Histórico juntos.
// Ficam de fora o voto (quem escreve é o eleitor e o voto não vai para o Histórico) e o org-setup (a Sociedade nasce na transação).
test("only org-write.ts opens transactions and writes the Histórico", () => {
  const using = (text: string, allowed: string[]) =>
    sourceFiles()
      .filter((f) => ![...allowed, "platform/org-write.ts"].includes(f.path) && f.text.includes(text))
      .map((f) => f.path);
  expect(using("db.transaction(", ["elections/voting.ts", "org/setup.ts"])).toEqual([]);
  expect(using("insert(schema.auditLogs", [])).toEqual([]);
});
