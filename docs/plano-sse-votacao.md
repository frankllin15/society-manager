# Votação em tempo real com SSE + Postgres NOTIFY — plano

> Documento de planejamento. Nada aqui foi implementado ainda.
> Objetivo: trocar o polling da votação (painel e cadastro a 3 s, telão a 3 s, celular do eleitor a 5 s) por avisos do servidor, sem perder o que o polling garante hoje: dados sempre corretos, acesso conferido em toda leitura e voto nunca ligado ao eleitor.

## 1. Situação atual

| Tela | Hoje | Onde |
|---|---|---|
| Painel, cabeçalho da eleição, telão | `GET /orgs/:orgId/elections/:id` a cada 3 s, pausado com `<dialog>` aberto | `useElection(..., { live: true })` em `election-layout.tsx` |
| Cadastro (lista de eleitores) | `GET .../voters` a cada 3 s | `election-setup.tsx` |
| Celular do eleitor | `GET /public/voting` a cada 5 s, só nos estados de espera | `vote.tsx` |

Com 50 celulares, isso dá cerca de 10 requisições por segundo, mesmo com nada mudando.

## 2. Ideia central

**O aviso diz só "a eleição X mudou"; quem recebe busca de novo pelos endpoints que já existem.**

```
escrita (mesa ou eleitor) ──tx──▶ pg_notify('election', '<electionId>:<tipo>')  (entregue no COMMIT)
                                         │
             API (cada processo): LISTEN election ──▶ hub em memória ──▶ conexões SSE daquela eleição
                                                                              │
                                    navegador: invalida a query do React Query ──▶ GET de sempre
```

Por que não mandar os dados no próprio aviso:
- A regra de acesso (mandato, código do eleitor) e a regra de sigilo (escrutínio aberto sem contagem) continuam num lugar só, nos GETs.
- O payload do NOTIFY tem limite de 8 KB e iria para todos os ouvintes.
- Se um aviso se perder, o próximo GET corrige tudo: não existe estado parcial no cliente.

## 3. Decisões

1. **Emitir pela aplicação, dentro da transação** (`select pg_notify(...)`): o Postgres só entrega no COMMIT, então escrita desfeita não avisa ninguém. Triggers no banco foram descartados: a tabela de votos não tem `election_id` (precisaria de consulta no trigger) e as escritas já passam por poucos pontos.
2. **Dois tipos de aviso, para não gerar uma enxurrada de requisições:**
   - `stage`: o que o celular mostra (etapa aberta ou fechada, eleito, presença marcada pela mesa, elegíveis, nomes, exclusão da eleição). Vai para **todos**: mesa, telão e celulares.
   - `progress`: um voto ou uma indicação a mais, credenciamento pelo próprio código e escritas que só a mesa vê (aceites, cargos novos ou removidos, lista antes de começar, lançar na Diretoria). Vai só para **mesa e telão**. Ajustado depois do code review: antes, todo credenciamento e toda escrita da mesa acordavam todos os celulares.

   Sem essa divisão, 50 votos × 50 celulares dariam 2.500 GETs em poucos segundos, pior que o polling.
3. **Agrupar avisos por eleição** no hub (no máximo um envio a cada 500 ms por conexão). Uma rajada de votos vira poucas atualizações do painel.
4. **Uma conexão LISTEN por processo da API**, separada do pool. O `postgres` 4.x já tem `sql.listen()`, com reconexão automática e acessível por `db.$client`. Funciona com mais de uma instância da API, porque cada uma escuta o banco.
5. **No cliente, `fetch` com leitura do stream em vez de `EventSource`.** O `EventSource` não manda headers, e o código do eleitor vai no header `X-Voter-Code`. Colocar o código na URL o faria aparecer no log do nginx, e a revisão do plano anterior vetou isso (I1). Um leitor de SSE sobre `fetch` tem ~30 linhas, serve à mesa e ao eleitor, e reconecta com espera crescente.
6. **Polling de segurança a 30 s** em todas as telas ao vivo. Ele cobre o que nenhum aviso cobre: API reiniciada, túnel caído e reconexão no meio de um evento. Ao reconectar o stream, o cliente busca de novo uma vez.

## 4. Pontos de infraestrutura

| Onde | O que fazer | Por quê |
|---|---|---|
| `apps/api/src/index.ts` | `idleTimeout: 60` no export do servidor | O Bun fecha conexões ociosas em 10 s por padrão: o SSE cairia sem parar |
| Resposta SSE | Heartbeat (`: ping`) a cada 20 s e header `X-Accel-Buffering: no` | Mantém o túnel da Cloudflare e o nginx vivos (a Cloudflare corta com ~100 s ociosos) e desliga o buffer do nginx sem mexer em `nginx.conf` |
| `apps/web/nginx.conf` | Nada, se o header acima bastar; senão, `proxy_buffering off` e `proxy_read_timeout 1h` só no caminho `/api/.../stream` | Conferir no teste pelo túnel (F5) |
| Service worker (`apps/web/sw.js`) | Nada: ele já ignora `/api/` | — |
| Proxy do Vite | Nada: repassa streams | — |
| Pool do Postgres | Nada: conexão SSE não segura conexão do banco; o LISTEN usa uma só por processo | — |

## 5. Fases

### F1 — Emissão no banco
- `apps/api/src/elections.ts`:
  - `notifyElection(tx, electionId, kind: "stage" | "progress")`, que faz `select pg_notify('election', $id || ':' || $kind)`;
  - chamar em toda escrita da mesa (`routes/elections.ts`): `withElection` emite `stage` e `withElectionBoardOnly` emite `progress`, conforme a divisão da decisão 2;
  - chamar em `/entrar`, `/indicar` e `/votar` com `progress` (`routes/voting.ts`): a presença e o andamento aparecem só no painel e no telão.
- Teste: o aviso chega depois do COMMIT e **não** chega quando a transação é desfeita (ex.: voto duplo).

### F2 — Hub e conexão LISTEN
- `apps/api/src/live.ts` (novo, ~60 linhas):
  - `startListening()` faz um único `db.$client.listen("election", onNotify)`, iniciado na primeira assinatura;
  - `subscribe(electionId, kinds, send)` devolve a função de cancelar; os ouvintes ficam em `Map<electionId, Set<listener>>`;
  - agrupamento de 500 ms por ouvinte (decisão 3);
  - `shortcut:` comentado: o hub vive em memória, o que basta porque cada processo tem o seu LISTEN.
- Teste unitário do hub: filtra por tipo, agrupa a rajada e remove o ouvinte quando a conexão fecha.

### F3 — Endpoints SSE (com `streamSSE` do Hono)
- **Mesa:** `GET /orgs/:orgId/elections/:id/stream`, atrás de `requireMandate`. Confere que a eleição é da sociedade, assina `stage` + `progress` e envia `event: changed` e o heartbeat.
- **Eleitor:** `GET /public/voting/stream`, autenticado pelo `requireVoter` (header `X-Voter-Code`, mesmo limite de códigos errados). Assina só `stage` da eleição do eleitor.
- Sem dados no evento: só o nome. Também nada de contagem, o que mantém o sigilo da seção 4 do plano da votação.
- `index.ts`: `idleTimeout: 60`.
- Testes de rota:
  - 403 para outra sociedade e 401 para código desconhecido;
  - depois de um voto, a mesa recebe `changed` e o eleitor não; depois de abrir um escrutínio, os dois recebem.

### F4 — Cliente
- `apps/web/src/live.ts` (novo): `useLiveInvalidate(url, headers, queryKey)`.
  - Lê o stream com `fetch`.
  - A cada `changed`, chama `invalidateQueries(queryKey)`. Se houver um `<dialog>` aberto, guarda o aviso e aplica quando a janela fechar (mesmo motivo da pausa atual: a cédula ou a lista não muda debaixo de uma confirmação).
  - Reconecta com espera de 1 → 2 → 5 → 10 s e invalida uma vez ao reconectar.
  - 45 s sem nenhum dado (nem o ping de 20 s) derruba a conexão e reconecta. Isso foi acrescentado na implementação: ao reiniciar a API, o proxy do Vite deixava a conexão do navegador aberta e muda.
  - Erro 4xx tenta de novo a cada 30 s, para o telão voltar sozinho depois do login.
  - **Reserva quando o SSE não funciona:** enquanto o stream não está confirmado (sem `ready` em 5 s, caiu ou ainda conectando), o hook busca no ritmo antigo, 3 s na mesa e no telão e 5 s no celular. Sem `ready`, só tenta o SSE de novo depois de 5 min, porque cada stream preso ocupa uma das 200 vagas do túnel rápido. Motivo: a documentação da Cloudflare diz que "Quick Tunnels do not support Server-Sent Events (SSE)", e no teste pelo `trycloudflare.com` os cabeçalhos chegaram, mas nenhum evento. Pelo nginx local o SSE funciona.
  - Fecha a conexão ao desmontar (`AbortController`).
- **Painel, cabeçalho e cadastro:** `useLiveInvalidate` no `ElectionLayout` (vale para todas as abas) com a chave `electionKey(orgId, electionId)`, que já cobre a lista de eleitores. Trocar `refetchInterval: live` por `refetchInterval: 30_000` e remover o `live` exportado.
- **Telão:** usa o mesmo hook. O destaque "Eleito(a)" de 12 s hoje some no polling seguinte; sem polling, agendar um `setTimeout` até `electedAt + 12 s` que força a renderização.
- **Celular:** `useLiveInvalidate("/api/public/voting/stream", { "x-voter-code": code }, ["vote", code])`. O `refetchInterval` passa para 30 s em todos os estados.

### F5 — Verificação
- `bun test` e `bun run typecheck`.
- No navegador (`alt-api` / `alt-web`): painel, telão e dois celulares de 375 px. Conferir que:
  - um voto atualiza o painel em menos de 1 s e não gera requisição nos celulares;
  - abrir um escrutínio atualiza os celulares;
  - derrubar e subir a API reconecta tudo sozinho.
- **Pela instância com túnel** (`bun run tunnel`): conferir que o stream não fica preso no buffer do nginx nem cai a cada 100 s. Se o header não bastar, aplicar o ajuste no `nginx.conf` da seção 4.
- Contar as requisições no Network com 1 minuto parado: deve ficar perto de zero, mais o polling de 30 s e os heartbeats.

## 6. Riscos e o que fica de fora
- **Conexões abertas:** cada celular mantém uma conexão. Para uma assembleia (dezenas de pessoas) isso não pesa no Bun. Para milhares, seria preciso medir.
- **Túnel rápido da Cloudflare:** sem SLA. O polling de 30 s é a rede de proteção se o streaming falhar por lá.
- **Fora do escopo:** WebSocket, mandar dados no evento e usar SSE em outras telas do sistema (só a votação precisa de tempo real).
