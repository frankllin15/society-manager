# Society Manager

Plataforma de gestão para sociedades internas (UMP, UPH, SAF…): sócios, caixa, contribuições, ACI (Anuidade por Contribuição Individual) paga à Federação, atividades e relatórios.

Documentos do projeto ficam em [`docs/`](docs): [plano de desenvolvimento](docs/plano-de-desenvolvimento.md), [checklist](docs/checklist.md), [guia visual](docs/guia-visual.md) e as decisões de arquitetura em [`docs/adr/`](docs/adr).

## Estrutura

```
apps/api         Hono no Bun (exporta AppType para o cliente tipado)
apps/web         React + TanStack Router/Query + Tailwind CSS (Vite)
packages/db      Drizzle: schema e migrations do Postgres
packages/shared  Regras de negócio puras (ex.: cálculo da ACI) com testes
```

Dentro de `apps/api/src`, `apps/web/src` e `packages/shared/src`, o código fica numa pasta por assunto (`cash`, `people`, `fees`, `elections`…), com o mesmo nome nos três ([ADR 0004](docs/adr/0004-uma-pasta-por-assunto.md)).

## Rodando

```bash
bun install
cp .env.example .env
bun run db:up        # Postgres no Docker
bun run db:migrate
bun run dev          # api :3000 e web :5173
```

**E-mail:** com `SMTP_HOST` preenchido no `.env`, o link de acesso e os convites da diretoria são enviados por e-mail (veja o exemplo do Gmail no `.env.example`). Sem ele, aparecem no console da API.

**Sociedade nova:** gere um link de uso único e envie a quem vai presidir. Quem abre cria a sociedade, o próprio login e a senha, e entra como presidente do ano. O primeiro argumento é a validade em dias (padrão 14) e o segundo, o endereço do site (padrão `WEB_URL` ou `http://localhost:5173`):

```bash
cd packages/db && bun --env-file=../../.env run create-org-invite 14 http://localhost:8080
```

**Acesso das pessoas:** na ficha da pessoa, **Gerar acesso** cria o login (ex.: `ana.souza`) e uma senha provisória legível, que vale 7 dias. A tela mostra uma mensagem pronta para mandar pelo WhatsApp. No primeiro acesso a pessoa cria a própria senha. **Redefinir senha** gera outra senha provisória e desconecta a pessoa dos outros aparelhos. Depois, a pessoa entra na tela **Diretoria** pelo nome. Quem tem e-mail também pode entrar pelo link no e-mail.

Para dar um mandato direto pelo terminal (ex.: recuperar o acesso de quem ficou sem nenhum presidente):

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

### Acesso externo (túnel da Cloudflare)

```bash
bun run tunnel
```

Sobe a instância e um túnel nomeado da Cloudflare, que publica o front em HTTPS no seu domínio (ex.: `https://sociedade.seudominio.com.br`). Não precisa abrir porta no roteador. HTTPS é o que permite instalar o app (PWA) no celular, e o túnel nomeado, ao contrário do rápido, suporta o SSE da votação.

Configuração (uma vez):

1. O domínio precisa estar na Cloudflare (conta gratuita): adicione o site e troque os nameservers no registrador pelos que ela indicar.
2. No painel Zero Trust → Networks → Tunnels, crie um túnel (Cloudflared), copie o token e, em Published application (aba Routes do túnel), aponte o subdomínio desejado para `HTTP` · `web:80`.
3. No `.env`, preencha `PUBLIC_URL=https://sociedade.seudominio.com.br` e `TUNNEL_TOKEN=<token>`.

- O endereço é fixo: reiniciar o computador ou o Docker não o muda, e os links dos e-mails usam sempre ele.
- Com `PUBLIC_URL` no `.env`, `bun run instance` também usa o endereço público nos links.
- Para parar só o túnel: `docker compose stop tunnel`.

### Backup

```bash
bun run backup
```

Cria `backups/AAAAMMDD_HHMMSS/` com o banco (`db.dump`) e os comprovantes (`storage/`). Logo depois de gerado, o arquivo do banco é conferido. Ficam os 14 backups mais recentes (`BACKUP_KEEP`). Para ter cópia fora do computador, defina `BACKUP_DIR` no `.env` com uma pasta sincronizada (por exemplo, a do Google Drive).

Para rodar todo dia às 22h no Windows (Agendador de Tarefas):

```bash
schtasks /create /tn "Backup Gestao Sociedade" /sc daily /st 22:00 /tr "cmd /c cd /d C:\Users\frank\source\repos\society-manager && bun run backup >> backups\backup.log 2>&1"
```

Restaurar:

```bash
bun run restore backups/AAAAMMDD_HHMMSS --test
```

Com `--test`, restaura num banco separado (`restore_check`) e compara as contagens com o atual, sem mexer em nada. Com `--yes`, **substitui** o banco e os comprovantes atuais pelos do backup, depois de fazer um backup de segurança do estado atual. Pare a API antes e reinicie depois.

O modo dev e a instância usam a mesma pasta de comprovantes (`.storage/`) e o mesmo banco, então um backup cobre os dois.

### Comprovantes no Google Drive (opcional)

Cada sociedade pode guardar os comprovantes numa pasta do próprio Google Drive (tela **Contas** → "Onde guardar os comprovantes"). Para isso, uma vez por instalação:

1. No [Google Cloud Console](https://console.cloud.google.com/), crie um projeto, ative a **Google Drive API** e configure a tela de consentimento OAuth (escopo `drive.file`).
2. Em **Credenciais**, crie um **ID do cliente OAuth** do tipo "Aplicativo da Web" com o URI de redirecionamento `<WEB_URL>/api/drive/callback` (ex.: `http://localhost:5173/api/drive/callback` no dev, `http://localhost:8080/...` na instância, ou o `PUBLIC_URL` do túnel). A tela Contas mostra o endereço exato.
3. Coloque `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` no `.env` e reinicie a API.

O acesso ao Drive fica cifrado no banco com uma chave derivada de `BETTER_AUTH_SECRET`: se trocar esse segredo, conecte o Drive de novo. **Os arquivos no Drive não entram no `bun run backup`**, que copia só `.storage/`; o Drive tem a própria lixeira e histórico.

### Teste de carga

Com a instância no ar (`bun run instance`) e o [k6](https://k6.io) instalado:

```bash
bun run load-test
```

Cria 5 sociedades de teste (150 pessoas, 800 lançamentos e 20 contas de diretoria cada), sobe até 100 usuários simultâneos navegando e gravando em `http://localhost:8080` por ~5 min, mostra os tempos por endpoint e o que mudou no Postgres (cache, locks, varreduras sequenciais), e apaga tudo no fim. Argumentos extras vão para o k6 (ex.: `bun run load-test --stage 20s:5` para um teste rápido).

`bun test` roda os testes (os de integração precisam do Postgres rodando), `bun run typecheck` checa os tipos de todos os pacotes.
Depois de mudar `packages/db/src/schema.ts`, rode `bun run db:generate` para criar a migration.

## Convenções

- Código, nomes e commits em **inglês**; comentários (só quando necessários) e textos da interface em **português**.
- Dinheiro sempre em **centavos** (inteiro); percentuais em **pontos-base** (2% = 200).
- Toda tabela de dados de uma sociedade tem `organization_id`.
- **Toda tela explica a si mesma**: cada rota declara `staticData.help` (no `help.ts` de cada assunto em `apps/web/src`), exibido pelo botão "Como funciona esta tela?".
