# Módulo de votação — plano

> Documento de planejamento. Nada aqui foi implementado ainda.
> Objetivo: reimplementar o SisVoto (`../sisvoto`) como um módulo do Gestão de Sociedade, usando o cadastro de sócios para montar a lista de eleitores. O repositório `sisvoto` não é alterado.
> Base: leitura do código dos dois projetos em 17/11/2026. Revisado no mesmo dia com os pontos de [`revisao-plano-votacao.md`](revisao-plano-votacao.md) (códigos C/I/M entre colchetes). Por decisão do usuário, o sigilo do voto **não** é requisito forte: basta a tela nunca ligar eleitor a voto (§4).

## 1. O que cada lado já tem

| | SisVoto | Gestão de Sociedade |
|---|---|---|
| Stack | Next 15 (server actions), SQLite (`node:sqlite`), JS | Hono no Bun + Drizzle/Postgres, React + TanStack Router/Query + daisyUI, TS |
| Mesa | Uma senha global (`ADMIN_PASSWORD`) | Diretoria com mandato no ano (`requireMandate`) |
| Eleitor | Delegado cadastrado à mão ou por CSV, agrupado por UMP, entra com código de 6 caracteres | Pessoas (`people`) com vínculo `memberships` (ativo/cooperador) por período |
| Regras | `lib/apuracao.js` (puro, testado), `acoes/conducao.js`, `acoes/delegado.js` | — |
| Registro | `auditoria` (texto livre por eleição, vira o "registro" e a ata) | `audit_logs` (entidade, antes/depois, `user_id` obrigatório) |
| Tempo real | Polling de 3 s (`AutoRefresh`) | React Query (`refetchInterval`) |

O SisVoto é uma eleição de **federação** (delegados de várias UMPs). Dentro de uma sociedade não há UMP: o agrupamento por UMP sai e os eleitores vêm do cadastro.

## 2. Tabelas

Todas com `organization_id`. Nenhuma tabela de voto leva `...timestamps`.

| SisVoto | Gestão de Sociedade | Colunas / mudanças |
|---|---|---|
| `eleicao` | `elections` | `name`, `reference_date` (quem é sócio ativo), `created_at` |
| `ump` | — | Sai |
| `delegado` | `election_voters` | `person_id` (anulável), **`name`** (foto do nome na inclusão) [I4], `code` com **unique global** [I1], `can_be_elected`, `present` |
| `cargo` | `election_offices` | `name`, `order`, `rule`, `max_nominations`, `nomination_status`, `elected_voter_id`, **`elected_at`** (destaque no telão) [I8], `mandate_role` (anulável) |
| `indicacao` | `election_nominations` | Igual |
| `candidatura` | `election_candidacies` | Igual (`pending`/`accepted`/`declined`) |
| `escrutinio` | `election_rounds` | + `election_id` (para o índice do M1) |
| `escrutinio_candidato` | `election_round_candidates` | Igual |
| `voto` | `election_votes` | `id` uuid aleatório, `round_id`, `candidate_voter_id` (nulo = branco). Sem data e sem eleitor |
| `comparecimento` | `election_attendance` | PK `(round_id, voter_id)`, `voted_at` (para o comprovante) |
| `auditoria` | `election_events` | `at`, `text`, **`kind`** (votação / cadastro / credenciamento) [I8], `user_id` **anulável** [M3] |

Índices de segurança [M1]: um escrutínio aberto por eleição e uma indicação aberta por eleição (índices únicos parciais), `unique (election_id, elected_voter_id)`, `unique (election_id, mandate_role)`.

## 3. Decisões

Tomadas:
1. **Quem vota:** sócios **ativos** na `reference_date` (`membershipOn(...).type === "active"`, mesmo padrão de `aci.ts`). Cooperadores ficam de fora.
2. **Lista de eleitores** [I5]:
   - Na criação, os ativos na data viram `election_voters`.
   - Botão **"Atualizar lista pelo cadastro"** enquanto nenhum cargo começou: inclui os novos ativos e aponta quem deixou de ser ativo, sem remover quem participou.
   - Incluir manualmente só pessoas do cadastro; se não for ativa na data, a tela avisa e grava evento.
   - `reference_date` só muda antes de começar, e trocá-la reaplica a atualização.
3. **Nome é foto** [I4]: `election_voters.name` guarda o nome da inclusão, e a ata antiga não muda se a pessoa for renomeada. Ao excluir uma pessoa, `people.ts` zera `person_id` nos eleitores (como já faz com `registrationRequests`).
4. **Código de 6 caracteres** [I1]: único em todo o banco, alfabeto sem 0/O/1/I. No aparelho fica em `sessionStorage`, com botão "Sair". Vai no header (`X-Voter-Code`), nunca na URL.
5. **Mesa = diretoria:** qualquer membro com mandato no ano conduz. Some o `ADMIN_PASSWORD`.
6. **Cargos padrão** = os 5 papéis de `mandateRoles`, já ligados ao `mandate_role`. "Secretário-Executivo" do SisVoto é da federação e sai.
7. **Excluir eleição** [M4]: só antes de qualquer cargo começar, com registro em `audit_logs` (entidade `election`). Depois disso a eleição fica.
8. **Fica de fora:** importação por CSV de delegados, UMPs, votar pela Área do sócio com login, eleições de federação.

9. **Presença** [I2]: como no SisVoto, **entrar com o código credencia como presente** (decisão do usuário). A mesa continua podendo marcar ausente ou presente. Consequência: quem tem o código vota de onde estiver, então a tela de códigos e a ajuda orientam a entregar os códigos **na assembleia**, e o envio por WhatsApp mostra esse aviso antes de copiar.

A confirmar com o usuário (o padrão vale se não houver resposta):
- **"Em dia com a contribuição"** [I5]: o estatuto exige isso para votar? Os dados já existem (`contributingMembers` em `aci.ts`). Padrão: não exigir.

## 4. Sigilo do voto (requisito simples)

Como no SisVoto: voto e comparecimento em tabelas separadas, sem data e sem eleitor no voto. O que a plataforma garante é que **nenhuma tela nem resposta da API liga eleitor a voto**:
- A API nunca devolve contagem de um escrutínio **aberto**, só "N de M presentes votaram" e quem falta [C4]. Resultado só depois de apurar, como no SisVoto. Um teste de rota cobre isso.
- Votar não chama `audit()` nem grava evento. O evento "fechou o Nº escrutínio" com o placar continua.

Não é objetivo esconder o vínculo de quem tem acesso direto ao banco. Isso fica escrito na ajuda da tela.

## 5. Concorrência [C2, C3]

O SQLite serializa tudo com `BEGIN IMMEDIATE`; o Postgres não. Regra única:
- Toda escrita do **eleitor** (`indicar`, `votar`) começa com `SELECT ... FROM elections WHERE id = $1 FOR SHARE`, depois tranca a própria linha em `election_voters ... FOR UPDATE`, e **só então** relê a etapa aberta e a presença. Isso impede voto ou indicação depois do fechamento e indicação dupla simultânea.
- Toda escrita da **mesa** sobre a eleição (condução e cadastro) começa com `FOR UPDATE` na eleição.
- Ordem dos locks sempre: eleição, depois eleitor. Assim não há deadlock.
- Ao apurar, conferir `count(votes) = count(attendance)` do escrutínio e abortar se divergir.
- O voto confere que o candidato está no escrutínio antes de gravar [M2].

## 6. Plano em fases

### F1 — Regras e banco
- `packages/shared/src/election.ts`: porta `pct`, `maioriaAbsoluta`, `mesaDecide`, `apurar`, `finalistas` (de `lib/apuracao.js`) e o texto do WhatsApp (de `lib/texto.js`), sem agrupar por UMP.
- `election.test.ts`: porta `apuracao.test.js` e acrescenta os casos do §7.
- Zod schemas das entradas em `packages/shared/src/schemas.ts`.
- Tabelas e índices do §2 em `packages/db/src/schema.ts` → `bun run db:generate`.

### F2 — API da mesa (`/orgs/:orgId/elections`, atrás de `requireMandate`)
`apps/api/src/routes/elections.ts`, na forma de `board.ts`:
- **Eleições:** listar (fase, cargos preenchidos, nº de eleitores), criar (foto dos ativos + cargos padrão ou cópia dos cargos de outra eleição; eleitores não são copiados), renomear, excluir (§3.7).
- **Cadastro:** cargos (criar/editar/remover com as travas de "cargo iniciado"), eleitores (atualizar lista, incluir pessoa, remover quem não participou, pode ser votado, presença).
- **Condução:** porta `acoes/conducao.js` 1:1 com os locks do §5. Validar no servidor que "incluir candidato" só vale antes do 2º escrutínio [I9].
- **Erros:** `Aviso` vira `c.json({ error, message }, 409)`, e `apiError` (`apps/web/src/api.ts`) passa a mostrar `body.message` quando vier [I3].
- **Leituras:** estado do painel (sem contagem de escrutínio aberto, §4), registro de eventos, dados da ata, CSV de códigos (`linhaCsv` com proteção contra fórmula).
- `people.ts`: zerar `person_id` em `election_voters` ao excluir pessoa, e atualizar o teste de pessoas [I4].
- **Testes** no padrão de `board.test.ts`:
  - fluxo completo de um cargo;
  - maioria absoluta → 3º escrutínio;
  - isolamento entre sociedades;
  - contagem de escrutínio aberto não aparece;
  - fechar × votar em paralelo.
  - `test-fixture.ts`: incluir as tabelas novas no `cleanup()` (filhas antes das mães) e aceitar headers extras em `f.request` [M8].

### F3 — API do eleitor (`/public/votacao`, sem login)
- `POST /entrar` (código → marca presente, grava evento de credenciamento sem `user_id` e devolve os dados do eleitor), `GET /` (etapa aberta + se já votou ou indicou), `POST /indicar`, `POST /votar`. Portar as validações de `acoes/delegado.js`, inclusive "precisa estar presente".
- **Limite de tentativas** [C1]: extrair o `tooManyRequests` de `public.ts` para um módulo comum, com opção de contar só falhas. Aqui conta só **código inexistente** em `POST /entrar` (ex.: 30 falhas em 10 min por IP). `GET /`, `/indicar` e `/votar` não são limitados: já exigem código válido. Motivo: pelo túnel e no Wi-Fi da igreja, todos os celulares chegam com o mesmo IP.
- **Testes:**
  - 50 eleitores no mesmo IP;
  - voto duplo simultâneo;
  - duas indicações simultâneas com nomes diferentes (só uma grava);
  - voto após fechar;
  - código inválido.

### F4 — Telas da mesa
Rotas em `apps/web/src/router.tsx`, tipos em `OrgPath`, e "Eleições" dentro de um grupo existente do menu (ex.: "Pessoas"), para não pôr um 7º item no dock do celular [M7]. Ajuda em `apps/web/src/help/elections.ts`, um tópico por tela [M9]. Usar os componentes da casa (`FormDialog`, `StatGrid`, `EmptyState`, `useFeedback`). As telas do SisVoto são a fonte de verdade do conteúdo:

- **Cabeçalho comum** (`sisvoto/app/mesa/[id]/layout.js`):
  - fase (Em preparação / Em votação / Concluída);
  - presentes/total;
  - **Copiar link de votação**, usando `WEB_URL` (não o host da requisição), com aviso quando for local;
  - abas Painel / Cadastro / Telão (nova aba) / Relatório / Registro.
- **Lista** `/sociedades/$orgId/eleicoes` (`app/mesa/page.js`): fase, "x de y cargos preenchidos", nº de eleitores, data, nova eleição com "estrutura inicial: padrão ou copiar de".
- **Cadastro** `/eleicoes/$electionId` (`app/mesa/[id]/page.js`):
  - eleitores com busca por nome/código, filtro de ausentes, interruptores Presente/Elegível, "Remover" só para quem não participou (com a explicação), "Atualizar lista pelo cadastro";
  - códigos: formato "ABC DEF", mostrar em tela cheia, CSV, texto do WhatsApp da lista, mensagem individual e link `wa.me` por pessoa via `people.phone` (`componentes/compartilhar.js`);
  - cargos com ordem, nome, regra e indicações por eleitor (0 = sem etapa), com as travas;
  - configurações: renomear, data de referência, zona de perigo.
- **Painel** `/eleicoes/$electionId/painel` (`painel/page.js` + `partes.js`), `refetchInterval: 3000`, pausado com `FormDialog` aberto [M11]:
  - faixa "Agora" com os 5 estados e barra de progresso;
  - "Faltam N" com os nomes, e confirmação ao fechar com faltantes;
  - stepper das etapas;
  - **Aceites:** Aceitou/Declinou (2º clique volta a "sem resposta"), nº de indicações, "incluído pela mesa", "Incluir candidato";
  - **Resultado** de cada escrutínio apurado: linha da maioria absoluta, %, "Confirmar eleito" só no vencedor ou quando a mesa decide, com o aviso "confirme que a pessoa aceitou o cargo";
  - texto do próximo passo e "Mais ações → Refazer cargo do zero".
- **Registro** `/eleicoes/$electionId/registro` (`auditoria/page.js`): filtro por `kind`.
- **Relatório** `/eleicoes/$electionId/ata` (`ata/page.js`, `componentes/impressao.js`):
  - aviso "não substitui a ata oficial";
  - Local e Data preenchidos na tela e impressos;
  - diretoria eleita;
  - por cargo: eleito com votos e %, indicações (só se `max_nominations > 0`) e cada escrutínio com total, brancos e regra atingida ou não;
  - eleitores e presentes;
  - anexo opcional do registro;
  - rodapé "gerado em".

### F5 — Eleitor e telão
- **Layout sem menu** [I7]: `staticData.bare: true` faz o `Shell` não desenhar a `AppBar`. Vale para `/votar` e o telão.
- **`/votar`** (fora do `authedRoute`; conteúdo de `sisvoto/app/votar/page.js`), testado primeiro em 375 px:
  - entrada do código;
  - nome e eleição no topo;
  - estado "ausente / presença não confirmada";
  - indicação com limite de marcações e busca acima de 15 nomes;
  - "Indicações registradas" com a lista;
  - cédula com **branco** e confirmação que repete a escolha;
  - comprovante com cargo, nº do escrutínio e hora;
  - espera com atualização automática, consultando só nos estados de espera, a cada 5 s [M10];
  - "Sair";
  - as mensagens de erro do SisVoto.
- **Telão** `/telao/$orgId/$electionId`, filho de `authedRoute` e fora de `orgRoute` (`sisvoto/app/telao/[id]/page.js`):
  - progresso "N de presentes já votaram/indicaram";
  - último resultado apurado com a linha da maioria;
  - "Empate: a mesa vai decidir";
  - destaque "Eleito(a)" por 12 s a partir de `elected_at`;
  - rodapé com os eleitos até agora e a diretoria eleita ao concluir;
  - estados "Em preparação" e "Aguardando a mesa";
  - com 401/403, mostra "Telão desconectado" e continua tentando.

### F6 — Integração com a Diretoria (opcional) [I6]
- Extrair `addMandate(tx, { orgId, personId, role, year, byUserId })` de `POST /board` e usar nos dois lugares.
- Na eleição concluída, **"Lançar como diretoria"**:
  - ano escolhido na tela (padrão: ano da `reference_date` + 1), validado por `allowedYear`;
  - prévia por cargo: ok / sem acesso (gerar na ficha) / já está na diretoria / cargo já ocupado no ano;
  - grava só os "ok".

### F7 — Verificação
- `bun test` e `bun run typecheck`.
- Eleição completa na sociedade "Teste Revisao Visual": 3 celulares simulados em 375 px votando **pelo túnel**, com painel e telão abertos, e ata impressa.

## 7. Regras do SisVoto que o port precisa manter [I9]
Cada item vira caso em `election.test.ts` ou nos testes de rota.
- **Presença:** indicar e votar exigem eleitor presente. Quórum, progresso e "faltam" contam só presentes.
- **Indicações:**
  - limite por cargo; ao fechar, só os indicados **elegíveis** viram candidatura pendente;
  - com `max_nominations = 0`, todos os elegíveis viram candidatos aceitos no 1º escrutínio;
  - aceites mudam a qualquer momento e valem para o próximo escrutínio.
- **Escrutínios:**
  - o 2º é recalculado a partir das candidaturas aceitas e elegíveis no momento, incluindo inclusões manuais;
  - o 3º é isso ∩ os dois mais votados (empate no 2º lugar entra);
  - limite de 3 escrutínios;
  - brancos contam no total da maioria absoluta;
  - empate na ordenação desfeito pelo nome;
  - "a mesa decide" quando não há vencedor no 3º ou na maioria simples.
- **Confirmar eleito:** só no **último** escrutínio, já apurado, com candidato dele, vencedor ou "mesa decide", e elegível. Eleito não concorre a outro cargo.
- **Travas:**
  - "participou" = indicou, foi indicado, concorreu, votou ou foi eleito; quem participou não pode ser removido;
  - cargo iniciado trava regra e indicações, mas nome e ordem continuam editáveis, e o cargo não pode ser removido.
- **Refazer cargo:** apaga indicações, escrutínios, votos e eleito só daquele cargo, fecha a etapa dele se estiver aberta e não toca nos outros.

## 8. Avisos para a ajuda
- Entrar com o código já conta como presente: entregue os códigos na assembleia. Quem recebe o código antes pode votar à distância [I2].
- A diretoria vê os códigos e quem falta votar, então pode votar no lugar de um ausente, como no SisVoto. Os eventos de presença guardam quem marcou [M5].
- Membro da diretoria sem pessoa ligada no cadastro conduz, mas não vota [M5].
- Conclua a eleição no mesmo ano: o mandato da mesa vira em 1º de janeiro, e no servidor em UTC isso é às 21h de 31/12 [M6].

## 9. Fora do módulo, mas vale corrigir
O `docker-compose.yml` publica o Postgres (`sm`/`sm`, superusuário) em `5432` em todas as interfaces. Na rede do local da assembleia, qualquer um poderia ler e **alterar** dados, votos inclusive. Publicar só em `127.0.0.1:5432` [C4].
