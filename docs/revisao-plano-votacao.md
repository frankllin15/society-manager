# Revisão do plano do módulo de votação

> Revisão crítica de `docs/plano-votacao.md` contra o código de `society-manager` (branch `feat/pwa-tunnel`) e de `../sisvoto`, em 17/11/2026.
> Nada foi implementado nem alterado nos dois repositórios; só este arquivo foi criado.
> Referências `sisvoto/...` são relativas a `C:\Users\frank\source\repos\sisvoto`.

Legenda: **Crítico** = quebra a votação ou o sigilo se implementado como está · **Importante** = funcionalidade/regra errada ou faltando · **Menor** = ajuste de detalhe.

---

## Crítico

### C1. O limite de tentativas do `public.ts` bloquearia a sala inteira em segundos
- **Plano (F3):** "Limite de tentativas por IP reaproveitando o `tooManyRequests` de `public.ts`".
- **Problema:** `tooManyRequests` conta **toda** chamada (não só as que falham) e corta em 10 por 10 min por IP. O eleitor faz polling (`GET /` a cada poucos segundos) + indicar + votar: passa de 10 no primeiro minuto. Pior: pelo túnel, todos os celulares chegam com o **mesmo IP**. O nginx anexa `$remote_addr` (o container do cloudflared) ao `X-Forwarded-For`, e a API usa o **último** item da lista. No Wi-Fi da igreja com NAT, ou em operadora com CGNAT, acontece o mesmo.
- **Evidência:** `apps/api/src/routes/public.ts:16-24` (janela de 10 min, `> 10`), `public.ts:85-87` (`at(-1)`), `apps/web/nginx.conf:14` (`$proxy_add_x_forwarded_for`), `docker-compose.yml:53-60` (túnel → `http://web:80`).
- **Correção sugerida:** contar só as **falhas** de `POST /entrar` (código inexistente), com limite mais alto (ex.: 30 falhas em 10 min). Não limitar `GET /`, `/indicar` nem `/votar`: essas já exigem um código válido. Com 32⁶ ≈ 1,07 bilhão de códigos e ~100 ativos, 30 tentativas dão chance desprezível. Extrair a função para um módulo comum, como o plano já prevê, mas com o parâmetro "só falhas". O teste do F3 deve simular 50 eleitores no mesmo IP.

### C2. `FOR UPDATE` só na condução não protege o voto/indicação contra "fechar"
- **Plano (§5):** "cada ação de condução faz `SELECT ... FROM elections WHERE id = $1 FOR UPDATE` [...]. O voto em si é protegido pela PK de `election_attendance`."
- **Problema:** no SQLite, `BEGIN IMMEDIATE` serializa também o voto (`sisvoto/lib/db.js:92-102`, `acoes/delegado.js:68-81`). No Postgres em READ COMMITTED, se o voto não tranca nada, esta sequência é possível:
  1. o voto T1 lê que o escrutínio está aberto;
  2. `fechar e apurar` (T2) trava a eleição, marca fechado, lê os contadores, grava o placar no registro e faz commit;
  3. T1 faz `INSERT attendance` + `UPDATE tally` e commit.

  O voto entra **depois** da apuração: o placar do registro fica diferente dos contadores, e `resultado()` recalculado para confirmar o eleito, para o telão e para a ata pode mudar quem venceu. O mesmo vale para `indicar` × `fechar indicações` (`conducao.js:30-44`): uma indicação gravada depois do fechamento não vira candidatura.
- **Evidência:** `sisvoto/acoes/delegado.js:27-37` e `68-81` (só checam "aberto" dentro da transação, o que só funciona com transação serializada). Hoje não há `FOR UPDATE` em nenhum lugar de `apps/api/src`.
- **Correção sugerida:** uma regra só, documentada no §5:
  - toda escrita do **eleitor** começa com `SELECT ... FROM elections WHERE id = $1 FOR SHARE` (Drizzle: `.for("share")`) e **só depois** relê a etapa aberta e o próprio eleitor (presença) dentro da transação;
  - toda escrita da **mesa** sobre a eleição (condução **e** cadastro: remover eleitor, presença, pode ser votado, editar/remover cargo, aceite, excluir) usa `FOR UPDATE`.

  Leitores compartilhados não se bloqueiam entre si. "Fechar" espera os votos em andamento e, depois dele, os votos novos encontram a etapa fechada (erro `fechado`). A ordem dos locks fica igual em todos (eleição primeiro), então não há deadlock. Ao apurar, conferir `sum(tallies) = count(attendance)` do escrutínio e abortar se divergir.

### C3. Indicação enviada duas vezes ao mesmo tempo ultrapassa o limite
- **Plano (§2 / §7):** `election_nominations` "Iguais"; "indicação com limite por cargo".
- **Problema:** o SisVoto barra a segunda indicação com "SELECT 1 ... WHERE indicador = ?" seguido de `INSERT`. Isso só é seguro com transação serializada. No Postgres, dois envios simultâneos com **conjuntos diferentes** passam pela checagem, e a PK `(cargo, indicador, indicado)` não impede: o eleitor fica com até 2 × `max_indicacoes`.
- **Evidência:** `sisvoto/acoes/delegado.js:34-36`, `lib/db.js:31-36`.
- **Correção sugerida:** em `indicar` e `votar`, trancar a linha do eleitor (`election_voters ... FOR UPDATE`) depois do `FOR SHARE` da eleição (C2). Isso também resolve o voto duplo por um caminho só, além da PK. Outra opção: uma tabela `election_nomination_submissions (office_id, voter_id) PK`. Incluir no F3 o teste "duas indicações simultâneas com nomes diferentes → só uma grava".

### C4. O §4 subestima o risco ao sigilo e deixa de fora os vazamentos mais prováveis
- **Plano (§4):** "regravar todos os contadores [...] (apaga o `xmin` do último voto). Risco residual: [...] correlacionar o último voto de cada candidato."
- **Problemas:**
  1. **Não é só o último voto.** Cada `UPDATE ... votes = votes + 1` deixa uma **tupla morta** do contador com `xmin` = transação daquele eleitor. A linha de `election_attendance` do mesmo eleitor tem o mesmo `xmin`, e ele **não some**: desde o PG 9.4 o *freeze* só marca bits e preserva o `xmin` original. Até o VACUUM, quem consulta as tuplas mortas (ex.: `pageinspect`) liga **todos** os votos. Regravar só os contadores cria mais uma versão e não apaga as anteriores. Depois do VACUUM, os bytes não são zerados e podem restar no arquivo da tabela.
  2. **WAL:** o `INSERT` em attendance e o `UPDATE` no contador ficam no `pg_wal` com o mesmo xid (dá para ler com `pg_waldump`) até o segmento ser reaproveitado. Num banco de pouca escrita isso pode levar semanas.
  3. **"Superusuário" aqui é qualquer um com a senha do repositório.** O compose cria `POSTGRES_USER: sm` / `POSTGRES_PASSWORD: sm` (o usuário inicial é superusuário) e publica `5432:5432` em todas as interfaces. Se o firewall do Windows deixar passar, qualquer pessoa na rede do local da assembleia pode **ler e alterar** os contadores.
  4. **Vazamentos pela aplicação, mais prováveis que o `xmin`:**
     - se o "estado do painel" (F2) devolver contadores do escrutínio **aberto**, a mesa vê "Faltam votar" encolher e um contador subir a cada 3 s e liga cada voto. O SisVoto só apura escrutínio fechado (`painel/page.js:160`; `resultado()` só é chamado para fechados);
     - pelo hábito do repo, a tabela de contadores levaria `...timestamps`, e um `updated_at` mudado a cada voto + `voted_at` da presença ligam voto e eleitor;
     - pela convenção de "toda escrita chama `audit()`", gravar `before/after` do contador junto do eleitor também liga os dois.
- **Evidência:** `docker-compose.yml:3-9`; `packages/db/src/schema.ts:24-28` (`timestamps`); `apps/api/src/audit.ts:16-19`; `sisvoto/lib/db.js:77-78` (o SisVoto guarda `comparecimento.quando` para o comprovante); `scripts/backup-lib.ts:25` (o `pg_dump` grava as linhas na ordem física: com contadores isso é inofensivo, com uma linha por voto vazaria a ordem).
- **Correção sugerida para o §4:**
  - Manter **contadores**. Não há esquema atômico no Postgres que elimine o vínculo pelo xid. Contadores são melhores que uma linha por voto porque o `pg_dump` não carrega a ordem dos votos.
  - Ao apurar, regravar **contadores e presença** do escrutínio na mesma transação (`UPDATE` em todas as linhas das duas tabelas). Depois do commit, rodar `VACUUM election_tallies, election_attendance` fora da transação: o usuário `sm` é dono das tabelas.
  - `election_tallies` sem `created_at`/`updated_at`; votar não chama `audit()` nem grava evento. O evento "fechou o Nº escrutínio" com o placar continua, como no SisVoto.
  - A API **nunca** devolve contadores de escrutínio aberto. Fazer um teste de rota para isso.
  - Publicar o Postgres só em `127.0.0.1:5432` e não ligar `log_statement`/`pg_stat_statements` em dia de eleição: o log de parâmetros mostraria `person_id` e candidato na mesma transação.
  - Reescrever o risco residual com honestidade: *"quem tem acesso ao banco como superusuário ou aos arquivos dele, durante a votação e até o VACUUM e a reciclagem do WAL, consegue ligar eleitor a voto. A diretoria pela tela, não."*

---

## Importante

### I1. Escopo e guarda do código de 6 caracteres
- **Plano (§3.3, F3):** "mantém o código"; "`/public/votacao`"; "O código vai no header de cada chamada; sem cookie novo".
- **Problema:** a rota pública não leva id de sociedade nem de eleição, então o código precisa ser **único em todo o banco**, como no SisVoto (`UNIQUE` global e `novoCodigo` checando a tabela toda). Um `unique(organization_id, code)`, no hábito do repo, permitiria colisão entre sociedades. O plano também não diz onde o código fica no aparelho. No SisVoto ele fica num cookie httpOnly de 14 h, e há "Não é você? Sair". Em `localStorage`, o código ficaria salvo para sempre num celular emprestado.
- **Evidência:** `sisvoto/lib/db.js:18`, `acoes/cadastros.js:12` e `95-100`, `lib/auth.js:28-31`, `app/votar/page.js:137-139`.
- **Correção:** índice único só em `election_voters.code`, com o alfabeto sem 0/O/1/I. Guardar em `sessionStorage`, com botão "Sair". O código nunca vai na URL: o nginx registra o caminho no log de acesso.

### I2. "Entrar com o código = presente" muda de sentido numa sociedade local
- **Plano (§3.3):** "Entrar com o código credencia como presente, como hoje".
- **Problema:** no SisVoto o código é entregue no credenciamento. Se a mesa mandar os códigos pelo WhatsApp antes (o plano prevê o texto do WhatsApp), quem abrir o link em casa vira "presente", entra no quórum e vota à distância.
- **Evidência:** `sisvoto/acoes/delegado.js:48-52`, `lib/consultas.js:59-61` (quórum = presentes).
- **Correção:** decidir no §3 e escrever na ajuda. Ou (a) os códigos só são entregues na assembleia, ou (b) entrar com o código **não** marca presença e só a mesa credencia. A opção (b) é a mais segura para o estatuto e é uma linha a menos de código.

### I3. Mensagens `409 { error, message }` não chegam à tela
- **Plano (F2):** "`Aviso` vira `c.json({ error, message }, 409)`".
- **Problema:** `apiError` só usa `message` para `weak_password`. Qualquer outro código desconhecido vira "Não foi possível concluir...", e a mesa perde avisos como "Feche as indicações antes".
- **Evidência:** `apps/web/src/api.ts:16` e `41`.
- **Correção:** no `apiError`, usar `body.message` quando vier (uma linha). Ou mapear cada código, mas são ~15 mensagens do SisVoto.

### I4. Nome por join com `people` quebra o histórico e a exclusão de pessoa
- **Plano (§3.2):** "o nome é lido de `people` por join; só a lista é congelada".
- **Problema:** (a) se alguém renomear a pessoa depois, a ata de uma eleição antiga muda. (b) O `DELETE /people/:id` apaga os dependentes um a um e não conhece `election_voters`: com FK sem cascata, ele vira **500**. Com cascata, apagaria presença e candidatura e mudaria resultados.
- **Evidência:** `apps/api/src/routes/people.ts:129-156`; `sisvoto/acoes/cadastros.js:151-152` (o SisVoto proíbe apagar quem participou).
- **Correção:** `election_voters.name` como foto do nome na inclusão e `person_id` aceitando nulo. Em `people.ts`, zerar a ligação (como já faz com `registrationRequests`). Ou bloquear com `person_in_election` quando a pessoa participou. Atualizar o teste de pessoas.

### I5. Foto da lista: quem entra depois e qual data vale
- **Plano (§3.1-2):** foto dos ativos na `reference_date`, na criação; a mesa pode incluir/remover.
- **Problema:** a eleição costuma ser criada semanas antes. Sócios arrolados depois ficam de fora sem ninguém perceber. "Incluir alguém" não diz se pode incluir cooperador ou não-sócio. Também não está definido o que acontece se a mesa mudar a `reference_date`.
- **Evidência:** o padrão "ativo na data" já existe em `apps/api/src/routes/aci.ts:52`; `membershipOn` está em `packages/shared/src/membership.ts:49-51`.
- **Correção:** (a) ação "Atualizar lista pelo cadastro", permitida enquanto nenhum cargo começou: inclui os novos ativos e aponta quem deixou de ser ativo, sem remover quem participou. (b) Incluir manualmente só pessoas do cadastro, com aviso e evento quando não for ativo na data. (c) `reference_date` só editável antes de iniciar, e trocá-la reaplica (a). Perguntar ao usuário se o estatuto exige "em dia com a contribuição": os dados já existem (`aci.ts:52-56`, `contributingMembers`).

### I6. F6: o `POST /board` não é reaproveitável como está e tem restrições que o plano ignora
- **Plano (F6):** "cria o mandato do eleito reaproveitando a lógica de `POST /board`"; "diretoria de {ano+1}".
- **Problema:**
  - a lógica está dentro do handler, não numa função;
  - exige `person.userId` (senão `person_without_access`);
  - só aceita o ano atual ou o seguinte (`allowedYear`);
  - recusa quem já está na diretoria daquele ano (`already_in_board`);
  - **não** impede dois mandatos com o mesmo cargo no ano: não há `unique` em `(org, role, year)`, então "lançar" sobre uma diretoria já cadastrada cria dois presidentes;
  - "ano+1" não diz de qual ano: uma eleição feita em janeiro para o próprio ano ficaria errada.
- **Evidência:** `apps/api/src/routes/board.ts:17-20`, `44-85`, `55`, `64-68`; `packages/db/src/schema.ts:183-193`.
- **Correção:**
  - extrair `addMandate(tx, { orgId, personId, role, year, byUserId })` de `board.ts` e usar nos dois lugares;
  - ano escolhido na tela (padrão: ano da `reference_date` + 1), validado por `allowedYear`;
  - antes de gravar, mostrar uma prévia por cargo: "ok / sem acesso / já está na diretoria / cargo já ocupado no ano";
  - lançar só os "ok".

### I7. Telão e `/votar` "sem menu" não saem de graça nas rotas atuais
- **Plano (F5):** `/votar` fora do `authedRoute`, "como `/ficha/$token`"; telão em `/sociedades/$orgId/eleicoes/$electionId/telao`, "tela cheia, sem menu".
- **Problema:**
  - o componente raiz `Shell` desenha a `AppBar` em **toda** rota, inclusive `/ficha`;
  - qualquer filha de `orgRoute` ganha o `OrgLayout`, com abas, dock inferior e `pageClass`;
  - o telão exige sessão de diretoria. Sessão expirada ou ano virado viram 401/403 na tela do projetor. O SisVoto tem o estado "Telão desconectado", que reconecta sozinho.
- **Evidência:** `apps/web/src/router.tsx:51-60` (Shell), `184-190` (`/ficha`), `236` (`orgRoute`); `apps/web/src/routes/org-layout.tsx:57-68`, `127-141`; `sisvoto/app/telao/[id]/page.js:39-49`.
- **Correção:**
  - telão como rota filha de `authedRoute` (fora de `orgRoute`), ex.: `/telao/$orgId/$electionId`;
  - flag `staticData.bare: true` que faz o `Shell` não desenhar a `AppBar`, usada no telão e em `/votar`;
  - no telão, tratar 401/403 com a mensagem "desconectado" e continuar tentando.

### I8. F4/F5 omitem boa parte das telas do SisVoto
O plano lista as rotas, mas não o que cada tela precisa ter. Itens do SisVoto que faltam:
- **Cabeçalho comum da eleição** (`sisvoto/app/mesa/[id]/layout.js:20-36`):
  - fase (Em preparação / Em votação / Concluída, regra de `consultas.js:53-57`);
  - "presentes/total";
  - **Copiar link de votação** com aviso quando o link é local (`componentes/compartilhar.js:18-19`). Aqui o endereço certo é `WEB_URL`/`PUBLIC_URL` do compose (`docker-compose.yml:27-28`), não o host da requisição;
  - abas Painel / Cadastro / Telão (nova aba) / Relatório / Registro.
- **Lista de eleições** (`app/mesa/page.js:40-66`): fase, "x de y cargos preenchidos", nº de eleitores, data de criação, "Estrutura inicial: padrão ou copiar de" (cargos com regra e nº de indicações; eleitores não são copiados).
- **Cadastro** (`app/mesa/[id]/page.js`):
  - código formatado "ABC DEF", mostrar em tela cheia e copiar mensagem individual (`compartilhar.js:58-80`). Aqui dá para usar `people.phone` num link `wa.me` por pessoa;
  - busca por nome/código e filtro de ausentes;
  - interruptores Presente/Elegível;
  - "Remover" só para quem não participou, com a explicação;
  - cargos com ordem, nome, regra, indicações por eleitor (0 = sem etapa) e as travas (`page.js:236-246`);
  - Configurações: renomear e zona de perigo.
- **Painel** (`painel/page.js` + `partes.js`):
  - faixa "Agora" com 5 estados (`page.js:26-80`) e barra de progresso;
  - "Faltam N" com os nomes;
  - confirmação ao fechar com faltantes (`page.js:38`, `55`);
  - *stepper* das etapas (`partes.js:32-46`);
  - **Aceites** com Aceitou/Declinou que volta a "sem resposta" no 2º clique, nº de indicações e "incluído pela mesa" (`partes.js:95-138`);
  - "Incluir candidato" manual;
  - **Resultado** de cada escrutínio com linha da maioria absoluta, % e "Confirmar eleito" só no vencedor ou quando a mesa decide, com o aviso "confirme que a pessoa aceitou o cargo" (`partes.js:49-93`);
  - texto do próximo passo;
  - "Mais ações → Refazer cargo do zero".
- **Registro**: filtro por tipo (votação / cadastro / credenciamento). O SisVoto deduz o tipo por regex sobre o texto (`auditoria/page.js:8-12`). Aqui é melhor gravar `kind` em `election_events`.
- **Relatório/ata** (`ata/page.js`):
  - aviso "não substitui a ata oficial" (l. 43);
  - campos Local e Data preenchidos na tela que saem na impressão (`componentes/impressao.js:6-13`);
  - diretoria eleita;
  - por cargo: eleito com votos e %, tabela de indicações (nº e resposta, só se `max_indicacoes > 0`) e cada escrutínio com total, brancos e "regra atingida ou não";
  - lista de eleitores e presentes (no lugar de "Delegados por UMP");
  - **anexo opcional** do registro, por checkbox (`impressao.js:17-25`);
  - rodapé "gerado em".
- **Telão** (`app/telao/[id]/page.js`):
  - destaque "Eleito(a)" por 12 s depois da confirmação (l. 36, 65-67). Isso precisa de `elected_at` em `election_offices`, que **falta no §2** (SisVoto: `eleito_em`, `db.js:74`);
  - progresso "N de presentes já votaram/indicaram";
  - último resultado apurado com a linha da maioria;
  - "Empate: a mesa vai decidir";
  - diretoria eleita ao concluir;
  - rodapé com os eleitos até agora;
  - estados "Em preparação" e "Aguardando a mesa".
- **Eleitor** (`app/votar/page.js`):
  - nome e eleição no topo;
  - estado "ausente";
  - "Indicações registradas", com a lista das próprias indicações;
  - limite de marcações na indicação e busca quando há mais de 15 nomes (l. 78-80);
  - cédula com **branco** e confirmação que repete a escolha ("não será possível alterar");
  - comprovante com cargo, nº do escrutínio e hora;
  - espera com atualização automática;
  - "Sair";
  - as mensagens de erro (l. 12-20).
- **Correção:** acrescentar esse checklist ao F4/F5, ou referenciar os arquivos acima como "fonte de verdade das telas".

### I9. Regras do SisVoto que o §7 não lista (e que um port "1:1" pode perder)
- **Presença e quórum:**
  - indicar e votar exigem **presente** (`delegado.js:28`, `69`);
  - quórum, progresso e "faltam" contam só presentes (`consultas.js:59-72`, `138-141`).
- **Indicações e candidaturas:**
  - ao fechar indicações, só os indicados **elegíveis** viram candidatura pendente (`conducao.js:37-39`);
  - com `max_indicacoes = 0`, todos os elegíveis viram candidatos já aceitos no 1º escrutínio (`conducao.js:58-62`).
- **Escrutínios:**
  - o 2º escrutínio é recalculado a partir das candidaturas aceitas e elegíveis naquele momento, incluindo inclusões manuais; o 3º é isso ∩ finalistas (`conducao.js:63-68`);
  - limite de **3 escrutínios** (`conducao.js:55`);
  - "a mesa decide" quando não há vencedor no 3º ou com maioria simples (`apuracao.js:6`);
  - brancos contam no total da maioria absoluta (`apuracao.js:3-4`);
  - empate na ordenação é desfeito pelo nome (`apuracao.js:20`).
- **Confirmar eleito:** só no **último** escrutínio, já apurado, com candidato dele, vencedor ou "mesa decide", e elegível (`conducao.js:96-104`).
- **Participação e travas:**
  - "participou" inclui ter indicado, ter sido indicado, ter concorrido, ter votado e ter sido eleito (`consultas.js:85-89`);
  - editar um cargo iniciado trava regra e indicações, mas nome e ordem continuam editáveis (`cadastros.js:25-40`);
  - aceites podem mudar a qualquer momento e valem para o próximo escrutínio (`conducao.js:111-120`);
  - "Refazer" funciona mesmo com etapa aberta daquele cargo e a fecha (`conducao.js:139-150`).
- **Lacuna do SisVoto a não portar:** "Incluir candidato" só aparece antes do 2º escrutínio (`painel/page.js:135`), mas o servidor não confere isso (`conducao.js:123-136`). Validar no servidor.
- **Correção:** acrescentar ao §7 e virar casos no `election.test.ts` e nos testes de rota.

---

## Menor

### M1. Índices como rede de segurança
- Índice único parcial para "um escrutínio aberto por eleição" e "uma indicação aberta por eleição". Isso exige `election_id` em `election_rounds`.
- `unique (election_id, elected_voter_id)` para ninguém ser eleito duas vezes.
- `unique (election_id, mandate_role)` nos cargos.
- Custam uma linha cada e pegam bug de lock esquecido (C2).

### M2. O voto precisa conferir que o contador existe
No voto, o `UPDATE tally ... WHERE round = $1 AND candidate = $2` precisa afetar **exatamente 1 linha**; senão a transação desfaz. Sem isso, um id inválido grava presença sem voto. O SisVoto checa o candidato antes (`delegado.js:73-77`).

### M3. `election_events.user_id` precisa aceitar nulo
O credenciamento pelo código não tem usuário. `audit_logs.userId` é `notNull` (`schema.ts:203`), então não dá para reaproveitar `audit()` para eventos da eleição. O plano já cria tabela própria; só deixar a coluna anulável.

### M4. Excluir eleição
O SisVoto apaga tudo sem registro (`acoes/mesa.js:42-46`). Neste repo o histórico "nunca é editado nem apagado" (`schema.ts:197`). Decidir: permitir excluir só antes de qualquer cargo começar, e gravar `audit_logs` (entidade `election`).

### M5. Mesa que também é eleitor ou candidato
A diretoria vê todos os códigos e a lista de quem falta votar, então pode votar no lugar de um ausente (igual ao SisVoto). O `user_id` nos eventos de presença ajuda a rastrear. Escrever na ajuda. Quem está na diretoria por conta só de e-mail, sem pessoa ligada (`board.ts:57-61`), conduz mas não vota: também vale explicar.

### M6. Ano do mandato e fuso
`requireMandate` compara com `new Date().getFullYear()` do servidor (`tenancy.ts:32`). O container da API roda em UTC, então o ano vira às 21h de 31/12 (BRT). Uma eleição que atravessa o ano tira o acesso da mesa no meio. O risco é baixo (a ajuda da Diretoria diz que a eleição é em outubro), mas vale uma linha na ajuda: "conclua a eleição no mesmo ano".

### M7. Menu no celular
O dock inferior já tem 6 assuntos (`org-layout.tsx:22-55`, `127-141`). Um 7º aperta a 375 px. Pôr "Eleições" como tela do grupo "Atividades" ou "Pessoas", ou trocar a ordem, e incluir as rotas no tipo `OrgPath` (`org-layout.tsx:6-19`).

### M8. Testes
- `createFixture().cleanup()` lista as tabelas uma a uma, sem cascata (`test-fixture.ts:49`): incluir as novas, das filhas para as mães.
- `f.request` não aceita headers extras (`test-fixture.ts:29-36`): os testes do eleitor (código no header, IP no `x-forwarded-for`) precisam disso.
- Faltam testes de "contador do escrutínio aberto não aparece" (C4) e de "fechar × votar em paralelo" (C2).

### M9. Ajuda
`staticData.help` recebe um `HelpTopic` de `apps/web/src/help/*.ts` (ex.: `help/board.ts`). Prever `help/elections.ts` com um tópico por tela, inclusive `/votar` (como `publicFormHelp`). No telão "bare" (I7) não há botão de ajuda.

### M10. Carga do polling no túnel
Cada celular consulta a cada 3 s, mais o painel e o telão. O túnel rápido da Cloudflare não tem SLA e tem limite de requisições simultâneas (conferir o número na documentação atual). Consultar só nos estados de espera, como o SisVoto (`votar/page.js:25`), com 5 s para o eleitor, e incluir o túnel no teste do F7.

### M11. Pausa da atualização
O `AutoRefresh` do SisVoto pausa durante confirmações e edições (`componentes/tela.js:7-8`). Com React Query o estado local do formulário não se perde, mas a lista de candidatos pode mudar por baixo de um diálogo de confirmação aberto. Basta não usar `refetchInterval` enquanto o `FormDialog` estiver aberto.

---

## Resumo
- O mapeamento de tabelas e as regras centrais de apuração estão corretos. O maior risco está na troca SQLite → Postgres: sem `FOR SHARE`/`FOR UPDATE` também nas escritas do eleitor, um voto ou indicação pode entrar depois da apuração (C2), ou indicações em dobro (C3).
- O §4 promete mais do que entrega. Tuplas mortas e o WAL ligam **todos** os votos até o VACUUM, não só o último. Os vazamentos mais prováveis são da própria aplicação (contadores ao vivo no painel, `updated_at`, `audit()`) e do Postgres exposto com `sm/sm` (C4).
- O `tooManyRequests` como está trava a votação inteira atrás do túnel (C1).
- As decisões do §3 precisam fechar: código único global e guardado só na sessão, presença separada do login, nome como foto e nova atualização da lista, e F6 com prévia e `addMandate` extraído.
- As telas F4/F5 estão subespecificadas: o checklist do I8 traz o que existe no SisVoto e o `elected_at` que falta no §2.
