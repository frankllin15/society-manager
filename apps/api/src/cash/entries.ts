import { schema } from "@sm/db";
import {
  categoryProblem,
  type EntryInput,
  type EntryOrigin,
  entryCategories,
  entryChangeProblem,
  entryPolicy,
  type SplitInput,
  type TransferInput,
} from "@sm/shared";
import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import type { Tx } from "../platform/db";
import { type Actor, lockOrganization, type OrgWrite, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// Único lugar que grava lançamentos (o último teste de entries.test.ts garante). Toda gravação passa por withEntries:
// trava a sociedade, confere mês fechado, referências e origem, e registra no histórico, tudo na mesma transação.

export type Entry = typeof schema.entries.$inferSelect;

const errorStatus = {
  not_found: 404,
  invalid_reference: 400,
  use_monthly_fees: 400,
  use_transfer: 400,
  use_aci: 400,
  split_not_allowed: 400,
  split_total_mismatch: 400,
  transfer_same_account: 400,
  direction_change: 400,
} as const;
type EntryErrorCode = keyof typeof errorStatus;

/** Recusa de uma gravação de lançamento. */
const entryError = (code: EntryErrorCode) => refuse(code, errorStatus[code]);

/** Abre a escrita com a sociedade travada; recebe c.var das rotas. */
export function withEntries<T>(actor: Actor, fn: (entries: Entries, w: OrgWrite) => Promise<T>): Promise<T> {
  return orgWrite(actor, async (w) => {
    await lockOrganization(w.tx, w.orgId);
    return fn(entriesOf(w), w);
  });
}

export type Entries = ReturnType<typeof entriesOf>;
type Link = "grantId" | "activityId" | "personId" | "customCategoryId";

function entriesOf({ tx, orgId, audit, own }: OrgWrite) {
  const T = schema.entries;
  const log = (entityId: string, action: "create" | "update" | "delete", before: unknown, after: unknown) =>
    audit({ entity: "entry", entityId, action, before, after });

  // O fechamento só vale para lançamentos vivos: os excluídos já saíram do Caixa.
  async function assertOpen(dates: (string | undefined)[]) {
    const closed = await closedMonthAmong(tx, orgId, dates);
    if (closed) throw refuse("month_closed", 409, { month: closed });
  }

  async function find(id: string) {
    const [row] = await tx
      .select()
      .from(T)
      .where(and(eq(T.organizationId, orgId), eq(T.id, id), isNull(T.deletedAt)));
    if (!row) throw entryError("not_found");
    return row;
  }

  // Conta, verba, atividade e pessoa precisam ser da mesma sociedade.
  async function assertReferences(input: Partial<Pick<EntryInput, "accountId" | Link>>) {
    await own(schema.accounts, [input.accountId]);
    await own(schema.councilGrants, [input.grantId]);
    await own(schema.activities, [input.activityId]);
    await own(schema.people, [input.personId]);
  }

  // Categoria própria: a fixa passa a ser a base dela. Trocar só a fixa solta a própria (ela não vale mais).
  async function withCustom<I extends Partial<EntryInput>>(input: I, before?: Entry): Promise<I> {
    if (input.customCategoryId) {
      const [custom] = await tx
        .select()
        .from(schema.customCategories)
        .where(
          and(
            eq(schema.customCategories.organizationId, orgId),
            eq(schema.customCategories.id, input.customCategoryId),
          ),
        );
      if (!custom) throw entryError("invalid_reference");
      return { ...input, category: custom.category };
    }
    if (input.category && input.customCategoryId === undefined && input.category !== before?.category)
      return { ...input, customCategoryId: null };
    return input;
  }

  return {
    /**
     * Lança uma entrada ou saída. A origem diz quem está lançando: o Caixa ("manual"), a Mensalidade ou a ACI.
     * `attach` grava o que a origem liga ao lançamento (ex.: meses pagos) e devolve o que vai junto no histórico.
     */
    async create(
      input: EntryInput,
      origin: Exclude<EntryOrigin, "transfer"> = "manual",
      attach?: (row: Entry) => Promise<object>,
    ) {
      input = await withCustom(input);
      const problem = categoryProblem(origin, input.category);
      if (problem) throw entryError(problem);
      await assertOpen([input.date]);
      await assertReferences(input);
      const [row] = await tx
        .insert(T)
        .values({ ...input, origin, direction: entryCategories[input.category].direction, organizationId: orgId })
        .returning();
      await log(row!.id, "create", null, { ...row, ...(await attach?.(row!)) });
      return row!;
    },

    /** Transferência: duas pernas (saída da origem, entrada no destino) ligadas pelo mesmo transferId. */
    async transfer({ date, fromAccountId, toAccountId, amount, description }: TransferInput) {
      await assertOpen([date]);
      const accounts = await tx
        .select({ id: schema.accounts.id, name: schema.accounts.name })
        .from(schema.accounts)
        .where(
          and(eq(schema.accounts.organizationId, orgId), inArray(schema.accounts.id, [fromAccountId, toAccountId])),
        );
      if (accounts.length !== 2) throw entryError("invalid_reference");
      const nameOf = new Map(accounts.map((a) => [a.id, a.name]));
      const transferId = crypto.randomUUID();
      const text = description || `Transferência de ${nameOf.get(fromAccountId)} para ${nameOf.get(toAccountId)}`;
      const common = {
        organizationId: orgId,
        transferId,
        date,
        amount,
        description: text,
        origin: "transfer" as const,
      };
      const legs = await tx
        .insert(T)
        .values([
          { ...common, accountId: fromAccountId, category: "transfer_out", direction: "out" },
          { ...common, accountId: toAccountId, category: "transfer_in", direction: "in" },
        ])
        .returning();
      for (const leg of legs) await log(leg.id, "create", null, leg);
      return legs;
    },

    /** Dividir: o lançamento original vira a 1ª parte e as demais são criadas com os mesmos dados e comprovantes. */
    async split(id: string, { parts }: SplitInput) {
      const before = await find(id);
      if (!entryPolicy(before.origin).canSplit) throw entryError("split_not_allowed");
      await assertOpen([before.date]);
      if (parts.reduce((sum, p) => sum + p.amount, 0) !== before.amount) throw entryError("split_total_mismatch");
      for (const p of parts) await assertReferences({ grantId: p.grantId ?? undefined });

      const label = (i: number) => `${before.description} (parte ${i + 1} de ${parts.length})`;
      const [first] = await tx
        .update(T)
        .set({
          amount: parts[0]!.amount,
          grantId: parts[0]!.grantId ?? null,
          description: label(0),
          updatedAt: new Date(),
        })
        .where(eq(T.id, before.id))
        .returning();
      const { id: _id, createdAt: _c, updatedAt: _u, ...copy } = before;
      const others = await tx
        .insert(T)
        .values(
          parts.slice(1).map((p, i) => ({
            ...copy,
            amount: p.amount,
            grantId: p.grantId ?? null,
            description: label(i + 1),
            splitFrom: before.splitFrom ?? before.id,
          })),
        )
        .returning();
      const attachments = await tx.select().from(schema.attachments).where(eq(schema.attachments.entryId, before.id));
      if (attachments.length) {
        await tx
          .insert(schema.attachments)
          .values(
            others.flatMap((o) => attachments.map(({ id: _a, createdAt: _ca, ...a }) => ({ ...a, entryId: o.id }))),
          );
      }
      await log(before.id, "update", before, { ...first, splitInto: others.map((o) => o.id) });
      for (const o of others) await log(o.id, "create", null, o);
      return [first!, ...others];
    },

    /** Alteração. `as` é a tela dona do lançamento quando é ela quem altera; sem ele, valem as regras do Caixa. */
    async update(id: string, changed: Partial<EntryInput>, as?: EntryOrigin) {
      const before = await find(id);
      const input = await withCustom(changed, before);
      // Vale para a data atual e para a nova: não dá para tirar nem colocar lançamento num mês fechado.
      await assertOpen([before.date, input.date]);
      // Só o que muda de fato conta: reenviar o valor atual de um campo travado não é alteração.
      const changes = Object.fromEntries(
        Object.entries(input).filter(([k, v]) => v !== before[k as keyof Entry]),
      ) as Partial<EntryInput>;
      const problem = as === before.origin ? null : entryChangeProblem(before.origin, changes);
      if (problem) throw entryError(problem);
      // Trocar a categoria não pode virar uma saída em entrada (ou o contrário) sem ninguém perceber.
      if (changes.category && entryCategories[changes.category].direction !== before.direction)
        throw entryError("direction_change");
      await assertReferences(input);
      const [sibling] = before.transferId
        ? await tx
            .select()
            .from(T)
            .where(and(eq(T.transferId, before.transferId), ne(T.id, before.id), isNull(T.deletedAt)))
        : [];
      if (sibling && input.accountId && input.accountId === sibling.accountId)
        throw entryError("transfer_same_account");

      const direction = input.category ? { direction: entryCategories[input.category].direction } : {};
      const [row] = await tx
        .update(T)
        .set({ ...input, ...direction, updatedAt: new Date() })
        .where(eq(T.id, before.id))
        .returning();
      await log(row!.id, "update", before, row);

      // Data, valor e descrição valem para as duas pernas da transferência.
      const shared = Object.fromEntries(
        Object.entries({ date: input.date, amount: input.amount, description: input.description }).filter(
          ([, v]) => v !== undefined,
        ),
      );
      if (sibling && Object.keys(shared).length) {
        const [other] = await tx
          .update(T)
          .set({ ...shared, updatedAt: new Date() })
          .where(eq(T.id, sibling.id))
          .returning();
        await log(sibling.id, "update", sibling, other);
      }
      return row!;
    },

    /** Exclusão lógica: some do Caixa, mas continua no banco e no histórico. `as` como em update. */
    async remove(id: string, as?: EntryOrigin) {
      const before = await find(id);
      await assertOpen([before.date]);
      const { canDelete, managedBy } = entryPolicy(before.origin);
      if (!canDelete && as !== before.origin) throw entryError(managedBy ?? "not_found");

      // Apagar uma perna da transferência apaga a outra junto, para o saldo não ficar torto.
      if (before.transferId) {
        const legs = await tx
          .update(T)
          .set({ deletedAt: new Date() })
          .where(and(eq(T.organizationId, orgId), eq(T.transferId, before.transferId), isNull(T.deletedAt)))
          .returning();
        for (const leg of legs) await log(leg.id, "delete", null, leg);
        return before;
      }
      const [row] = await tx.update(T).set({ deletedAt: new Date() }).where(eq(T.id, before.id)).returning();
      // Excluir um pagamento de mensalidade libera os meses que ele cobria; o histórico guarda quais eram.
      const coverages = await tx
        .delete(schema.feeCoverages)
        .where(eq(schema.feeCoverages.entryId, before.id))
        .returning();
      await log(before.id, "delete", coverages.length ? { ...before, coverages } : before, row);
      return before;
    },

    /** Desfaz a ligação dos lançamentos com uma verba, atividade ou pessoa que vai ser excluída. */
    async unlink(link: Link, id: string) {
      const linked = await tx
        .select()
        .from(T)
        .where(and(eq(T.organizationId, orgId), eq(T[link], id)));
      // Fechar o mês congela também as ligações: a execução da verba depende delas.
      await assertOpen(linked.filter((e) => !e.deletedAt).map((e) => e.date));
      for (const before of linked) {
        const [row] = await tx
          .update(T)
          .set({ [link]: null, updatedAt: new Date() })
          .where(eq(T.id, before.id))
          .returning();
        await log(before.id, "update", before, row);
      }
    },
  };
}

/** Primeiro mês fechado entre as datas (AAAA-MM-DD), como "03/2025"; null se todas estão em meses abertos. */
async function closedMonthAmong(tx: Tx, orgId: string, dates: (string | undefined)[]) {
  const months = [...new Set(dates.filter((d): d is string => !!d).map((d) => d.slice(0, 7)))];
  if (months.length === 0) return null;
  const [closed] = await tx
    .select({ year: schema.monthClosings.year, month: schema.monthClosings.month })
    .from(schema.monthClosings)
    .where(
      and(
        eq(schema.monthClosings.organizationId, orgId),
        or(
          ...months.map((m) =>
            and(
              eq(schema.monthClosings.year, Number(m.slice(0, 4))),
              eq(schema.monthClosings.month, Number(m.slice(5, 7))),
            ),
          ),
        ),
      ),
    )
    .limit(1);
  return closed ? `${String(closed.month).padStart(2, "0")}/${closed.year}` : null;
}
