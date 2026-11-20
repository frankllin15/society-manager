// Dados de teste isolados por execução; precisa do Postgres rodando.
import { schema } from "@sm/db";
import type { MandateRole } from "@sm/shared";
import { inArray } from "drizzle-orm";
import { createApp } from "./app";
import { db } from "./db";

export const currentYear = new Date().getFullYear();

export function createFixture() {
  const app = createApp(async (req) => req.headers.get("x-test-user"));
  const userIds: string[] = [];
  const orgIds: string[] = [];

  return {
    app,
    async org(name: string) {
      const [org] = await db.insert(schema.organizations).values({ name }).returning();
      orgIds.push(org!.id);
      return org!.id;
    },
    async user(orgId: string, role: MandateRole, year = currentYear) {
      const id = `test-${crypto.randomUUID()}`;
      await db.insert(schema.authUsers).values({ id, name: "Test", email: `${id}@test.local` });
      await db.insert(schema.mandates).values({ organizationId: orgId, userId: id, role, year });
      userIds.push(id);
      return id;
    },
    request(path: string, user?: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
      const headers: Record<string, string> = { ...init.headers, ...(user ? { "x-test-user": user } : {}) };
      if (init.body !== undefined) headers["content-type"] = "application/json";
      return app.request(path, {
        method: init.method ?? "GET",
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
    },
    /** Para os testes que criam sociedades ou contas pela própria API (criar sociedade, gerar acesso). */
    track(ids: { orgId?: string; userId?: string }) {
      if (ids.orgId) orgIds.push(ids.orgId);
      if (ids.userId) userIds.push(ids.userId);
    },
    async cleanup() {
      if (orgIds.length) {
        // Contas criadas por "Gerar acesso" ficam ligadas às pessoas das sociedades de teste.
        const linked = await db.select({ userId: schema.people.userId }).from(schema.people).where(inArray(schema.people.organizationId, orgIds));
        for (const { userId } of linked) if (userId) userIds.push(userId);
        await db.delete(schema.orgSetupInvites).where(inArray(schema.orgSetupInvites.organizationId, orgIds));
        // As tabelas da votação saem junto com a eleição (cascata).
        for (const t of [schema.driveConnections, schema.elections, schema.auditLogs, schema.annualReportTexts, schema.activityAttendance, schema.aciPayments, schema.monthClosings, schema.registrationRequests, schema.personDonations, schema.attachments, schema.feeCoverages, schema.transactions, schema.councilGrants, schema.activities, schema.accounts, schema.socialYears, schema.mandates, schema.memberships, schema.people]) {
          await db.delete(t).where(inArray(t.organizationId, orgIds));
        }
        await db.delete(schema.organizations).where(inArray(schema.organizations.id, orgIds));
      }
      if (userIds.length) await db.delete(schema.authUsers).where(inArray(schema.authUsers.id, userIds));
    },
  };
}
