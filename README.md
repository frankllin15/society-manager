# Society Manager

Plataforma de gestão para sociedades internas (UMP, UPH, SAF…): sócios, caixa, mensalidades, repasse à Federação, atividades e relatórios.

Documentos do projeto ficam em [`docs/`](docs): [plano de desenvolvimento](docs/plano-de-desenvolvimento.md) e [checklist](docs/checklist.md).

## Estrutura

```
apps/api         Hono no Bun (exporta AppType para o cliente tipado)
apps/web         React + TanStack Router/Query + Tailwind CSS (Vite)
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

Em `bun run dev`, a API reinicia sozinha quando muda algo em `apps/api` ou `packages/`, e o front atualiza na hora (hot reload).

### Instância no Docker (versão de produção)

```bash
bun run instance
```

Sobe Postgres, API e front em **http://localhost:8080** e continua rodando em segundo plano, inclusive depois de reiniciar o Docker. As migrations rodam sozinhas quando a API sobe. Para atualizar a instância com o código novo, rode o mesmo comando de novo. O link de acesso aparece no log da API:

```bash
docker compose logs -f api
```

As imagens têm duas etapas: a de build instala as dependências e gera o bundle (API) ou os arquivos estáticos (front). A final leva só o resultado: Bun com o bundle para a API, e nginx servindo o front e repassando `/api` para a API.

Não usamos `docker compose watch`: no Windows ele dispara reconstruções duplicadas que deixam containers presos. Para acompanhar em tempo real, use `bun run dev`. As duas formas usam o mesmo banco.

`bun test` roda os testes (os de integração precisam do Postgres rodando), `bun run typecheck` checa os tipos de todos os pacotes.
Depois de mudar `packages/db/src/schema.ts`, rode `bun run db:generate` para criar a migration.

## Convenções

- Código, nomes e commits em **inglês**; comentários (só quando necessários) e textos da interface em **português**.
- Dinheiro sempre em **centavos** (inteiro); percentuais em **pontos-base** (2% = 200).
- Toda tabela de dados de uma sociedade tem `organization_id`.
- **Toda tela explica a si mesma**: cada rota declara `staticData.help` (ver `apps/web/src/help`), exibido pelo botão "Como funciona esta tela?".
