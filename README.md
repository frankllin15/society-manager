# Society Manager

Plataforma de gestão para sociedades internas (UMP, UPH, SAF…): sócios, caixa, mensalidades, repasse à Federação, atividades e relatórios.

Documentos do projeto ficam em [`docs/`](docs): [plano de desenvolvimento](docs/plano-de-desenvolvimento.md) e [checklist](docs/checklist.md).

## Estrutura

```
apps/api         Hono no Bun (exporta AppType para o cliente tipado)
apps/web         React + TanStack Router/Query (Vite)
packages/db      Drizzle: schema e migrations do Postgres
packages/shared  Regras de negócio puras (ex.: cálculo do repasse) com testes
```

## Rodando

```bash
bun install
cp .env.example .env
bun run db:up        # Postgres no Docker
bun run db:migrate
bun run dev          # api :3000 e web :5173
```

**Primeiro acesso:** entre pelo `/login` com seu e-mail. Em desenvolvimento, o link de acesso aparece no console da API. Depois, conceda o mandato a você:

```bash
cd packages/db && bun --env-file=../../.env run grant-mandate voce@email.com president 2026 "UMP IPN"
```

`bun test` roda os testes (os de integração precisam do Postgres rodando), `bun run typecheck` checa os tipos de todos os pacotes.
Depois de mudar `packages/db/src/schema.ts`, rode `bun run db:generate` para criar a migration.

## Convenções

- Código, nomes e commits em **inglês**; comentários (só quando necessários) e textos da interface em **português**.
- Dinheiro sempre em **centavos** (inteiro); percentuais em **pontos-base** (2% = 200).
- Toda tabela de dados de uma sociedade tem `organization_id`.
- **Toda tela explica a si mesma**: cada rota declara `staticData.help` (ver `apps/web/src/help`), exibido pelo botão "Como funciona esta tela?".
