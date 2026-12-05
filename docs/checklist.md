# Checklist de desenvolvimento

Marque com `[x]` o que estiver concluído, e anote o commit ou PR ao lado quando fizer sentido. O contexto de cada fase está no [plano de desenvolvimento](plano-de-desenvolvimento.md).

Para cada tela nova, vale a regra: **ela só está pronta quando tem ajuda** (`staticData.help` com objetivo, passo a passo e glossário).

## Fase 0: Esqueleto

- [x] Monorepo com workspaces do Bun e TypeScript (`42f41ad`)
- [x] Postgres no Docker Compose e migration inicial (`42f41ad`)
- [x] API Hono com `/api/health` e cliente tipado (`42f41ad`)
- [x] Web com TanStack Router e Query e painel de ajuda por rota (`42f41ad`)
- [x] Cálculo da ACI em `shared`, com testes (`42f41ad`)
- [x] Quebras de linha LF fixadas com `.gitattributes` (`e4e54e0`)
- [x] Pasta `docs` com o plano e esta checklist

## Fase 1: MVP (meta: janeiro de 2027)

### Base

- [x] Login com Better Auth (link de acesso por e-mail, sem senha)
- [x] Login e senha: login curto gerado pelo nome (ex.: ana.souza) ou e-mail; sem cadastro aberto; poucas tentativas por minuto; sessão de 30 dias; "Trocar senha" no topo
- [x] Gerar acesso e redefinir senha na ficha da pessoa: senha provisória legível (palavra-palavra-número) que vale 7 dias, troca obrigatória no primeiro acesso, mensagem pronta para o WhatsApp; redefinir desconecta os outros aparelhos
- [x] Esqueci a senha: entrar pelo link no e-mail e, em até 30 minutos, criar a senha nova em "Trocar senha" sem a anterior; conta só com link cria a primeira senha sem "senha atual"
- [x] Envio real de e-mail por SMTP (link de acesso e convite da diretoria); sem SMTP, sai no console
- [ ] Configurar o SMTP de verdade (conta de e-mail da sociedade) e testar a entrega
- [x] Organizações e mandatos (cargo + ano), com script `grant-mandate` para o primeiro acesso
- [x] Permissões: todo membro da diretoria pode fazer todas as ações (sem restrição por cargo); o histórico registra quem fez
- [x] Tela Diretoria: qualquer membro inclui (com convite por e-mail) e remove membros do ano atual e do eleito; ninguém remove o próprio mandato
- [ ] Acesso só de leitura para quem teve mandato em anos anteriores
- [x] Middleware que filtra os dados por sociedade, com teste que impede uma sociedade de ler dados de outra
- [x] Histórico de alterações (quem, o quê, valor anterior e novo, quando), gravado na mesma transação
- [x] Tela de histórico de alterações: mais recentes primeiro, filtro por tipo, valores legíveis (reais, datas, nomes de categoria), paginação sem pular registros da mesma transação
- [ ] Histórico de um registro específico a partir dele (ex.: botão na linha do Caixa)
- [x] Layout com menu e navegação
- [x] Tratamento de erros e validação com Zod compartilhada entre API e web
- [x] Tailwind CSS no front

### Parâmetros do ano

- [x] Cadastro do ano social: valor da mensalidade, salário mínimo, % da ACI, saldo inicial
- [x] Tela de ajuda explicando cada parâmetro e onde ele é decidido (plenária)

### Pessoas e sócios

- [x] Cadastro de pessoas (sócias ou não) com perfil para a estatística: nascimento, sexo, estado civil, escolaridade, filhos
- [x] Vínculo de sócio com tipo e período: arrolar, mudar tipo (mantém histórico) e desarrolar
- [x] Campos da ficha cadastral da UMP: endereço, profissão, quantos filhos, igreja, cargo na igreja, cargo na UMP, oficial da igreja (presbítero/diácono) e "cadastrado como doador" (sangue, medula, órgãos); em grupos como na ficha em papel (identificação, perfil, dados eclesiásticos), também na ficha pública e na área do sócio
- [x] Doações do ano na ficha da pessoa (sangue, medula, plaqueta, roupa, alimentos, higiene, literatura, cabelo, ofertas, outras), uma lista por ano
- [x] Remover pessoa (cadastro duplicado ou feito por engano): só sem lançamentos nem contribuições no Caixa; vínculos, presença e doações saem junto; fica no histórico
- [x] Escolaridade detalhada (fundamental, médio e superior completo/incompleto, técnico, especialização, mestrado, doutorado, pós-doutorado); no relatório, conta nas 5 faixas da Federação pelo nível concluído
- [x] Lista com filtro por situação (ativo, cooperador, desligado, não sócio)
- [x] Ficha cadastral por link público (sem login), com autorização LGPD, fila de aprovação, sugestão de atualizar quem já existe, link regenerável ou desativável
- [x] Proteções da ficha pública: segredo no link, campo isca para robôs, limite por IP e teto de fichas pendentes
- [ ] Limite por IP compartilhado (hoje é em memória; trocar se houver mais de uma API)
- [x] Restringir dados sensíveis à diretoria: o sócio só vê os próprios dados; as rotas da sociedade exigem mandato
- [x] Importação de pessoas por CSV (Google Sheets ou Excel): modelo para baixar, colunas com nomes parecidos, linhas de título ignoradas, prévia com erros e avisos, duplicados pulados, tudo ou nada
- [ ] Importar o rol real de 2026 (pela diretoria; a coluna "Nome" da planilha atual fica sobre o número, então use o modelo ou ajuste o cabeçalho)

### Caixa

- [x] Contas (banco e espécie): cadastro e renomear
- [x] Transferência entre contas (duas pernas ligadas; não conta no resultado; editar valor ou data muda as duas; excluir uma exclui as duas)
- [ ] Saldo por conta (precisa do saldo inicial de cada conta; hoje o saldo inicial é um total só)
- [x] Categorias fixas de lançamento (a categoria define entrada ou saída)
- [x] Tabela estilo planilha: edição na célula, teclado, linha nova no fim, salvamento por célula
- [x] Filtro por mês, resumo do período (saldo anterior, entradas, saídas, resultado, saldo final) e saldo acumulado
- [ ] Filtros por categoria e atividade
- [x] Marcação de dinheiro de terceiros fora do resultado
- [x] Exclusão lógica (com registro no histórico)
- [x] Caixa de anos anteriores (escolha do ano: atual e dois anteriores)
- [x] Fechamento e reabertura de mês (qualquer membro da diretoria, com registro no histórico): bloqueia criar, alterar, mover data, excluir, transferir e pagar mensalidade no mês; comprovantes ainda podem ser anexados

### Comprovantes

- [x] Interface `StorageProvider` em `apps/api/src/storage.ts` (só a API usa, então não virou pacote)
- [x] Adaptador de disco local (desenvolvimento em `.storage/`, instância com volume Docker)
- [x] Anexar foto ou PDF (até 10 MB) por lançamento no Caixa, abrir e remover, com histórico
- [x] Arquivo servido com `nosniff` e CSP `sandbox` (arquivo enviado nunca executa script)
- [x] Comprovante como link externo https: "Colar link" ao lado de "Anexar" no Caixa e no Lançamento rápido (comprovantes antigos do Drive)
- [x] Adaptador Google Drive (`apps/api/src/drive.ts`: OAuth por sociedade, escopo `drive.file`, refresh token cifrado com AES-GCM); cada comprovante abre do provedor em que foi gravado
- [x] Tela de configuração do provedor por sociedade (seção "Onde guardar os comprovantes" em Contas: conectar o Drive e escolher Drive ou este computador para os próximos)
- [ ] Testar o Drive de ponta a ponta com um cliente OAuth real do Google Cloud (os testes simulam a API do Google)
- [x] Backup da pasta de comprovantes junto com o banco (`bun run backup`); dev e instância usam a mesma pasta `.storage/`

### Mensalidades / contribuições

- [x] Modelo de contribuição por ano nos Parâmetros: mensalidade, anuidade (% do salário mínimo) ou sem cobrança; a tela Contribuições se adapta
- [x] Trocar o modelo de um ano que já tem pagamentos: bloqueado, com aviso para desfazer os pagamentos antes (outros parâmetros continuam editáveis)
- [x] Lançamento de pagamento ligado aos meses cobertos (1 pagamento cobre N meses e pode ser de um casal)
- [x] Bloqueio de mensalidade para quem não era sócio ativo no mês, com sugestão de lançar como doação
- [x] Bloqueio de mês pago duas vezes
- [x] Painel de adimplência: pagou tudo, metade ou mais, menos da metade, nada
- [x] Mensalidade só pela tela Mensalidades; excluir o lançamento no Caixa libera os meses
- [x] Conferir e desfazer um pagamento direto na tela Contribuições (clique no ✓); corrigir = desfazer e registrar de novo
- [x] Pagamento que cruza anos (ex.: dezembro e janeiro no mesmo PIX): um lançamento só, marcado nas duas grades; o arrecadado de cada ano fica com a parte proporcional

### Banco de dados

- [x] Índices prioritários: caixa por sociedade e data, vínculos por pessoa, pessoas por nome, histórico por registro, meses pagos por ano e por lançamento

## Fase 2: Gestão completa

### Atividades

- [x] Cadastro de atividade (data ou período, local, descrição do que aconteceu, ênfase, parceiros, recorrente)
- [x] Presença de sócios e não sócios, com papel (participante, ministrou, organizou), visitante cadastrado na hora e quantidade sem cadastro
- [x] Gastos e entradas ligados à atividade pela coluna "Atividade" do Caixa, com resultado na atividade
- [x] Quadro "De onde veio o dinheiro" na atividade: pago com verba, com inscrições e outras entradas, e o que saiu do caixa da sociedade
- [x] Calendário como lista do ano (próximas e realizadas por mês)
- [x] Calendário em grade mensal (botões Lista e Mês; setas passam de mês e de ano; atividade de vários dias aparece em cada dia; hoje destacado)

### Verbas

- [x] Verba do Conselho: aprovado, recebido, a receber, gasto, devolvido e saldo (negativo avisa que o caixa cobriu)
- [x] Lançamentos ligados à verba pela coluna "Verba" do Caixa; verbas no relatório anual até a data de corte
- [x] Dividir lançamento no Caixa (ex.: parte com a verba, parte com as inscrições), mantendo data, categoria, atividade e o mesmo comprovante

### ACI (Anuidade por Contribuição Individual)

- [x] Simulação das duas bases lado a lado, com saldo depois da ACI e aviso quando falta dinheiro (data de referência escolhida)
- [x] Confirmação: grava os valores usados e gera o lançamento de saída; uma por ano
- [x] Arredondamento automático do valor por sócio ao real mais próximo (antes de multiplicar)
- [x] Valor informado diferente do calculado (ex.: ajuste cobrado pela Federação), com alerta recomendando o calculado e, para diferença no número de sócios, corrigir o cadastro; o calculado fica guardado ao lado
- [x] Desfazer confirmação (tira o lançamento do Caixa; o lançamento não pode ser alterado nem excluído pelo Caixa)
- [x] Auxílio do Conselho para a ACI: cadastrado como verba e ligado ao recebimento no Caixa

### Relatórios

- [x] Estatística calculada na data de corte (tipo de sócio, sexo, faixa etária pela data de nascimento, estado civil, escolaridade, filhos; "não informado" quando falta)
- [x] Relatório financeiro com data de corte: saldo inicial, receitas e despesas por categoria, resultado, terceiros à parte, saldo, resumo mensal, contribuições, ACI e lançamentos detalhados (opcional)
- [x] Relatório anual no formato de 2026 (diretoria, atividades recorrentes e por mês, alvo, estatística, finanças, diretoria eleita, considerações), com textos livres salvos por ano
- [x] Exportação em PDF (impressão do navegador, com página limpa e espaço para assinaturas)
- [ ] Exportação em DOCX (para editar no Word)
- [ ] Estatística com os dados novos, como na aba "Dados dos sócios" da planilha: doações do ano, doadores cadastrados, filhos por sexo (deficiência por tipo exigiria trocar o texto livre por tipos)

## Fase 3: Área do sócio

- [x] Login do sócio: login e senha (ou link no e-mail); o sócio é reconhecido pela conta ligada ao cadastro (ou pelo e-mail, se ainda não tiver conta ligada)
- [x] Minhas contribuições (mensalidade ou anuidade do ano, por período)
- [x] Próximas atividades
- [x] Atualização do próprio cadastro: vira ficha pendente para a diretoria aprovar (o e-mail de login não muda por ali)
- [ ] Notificações de atividades (e-mail ou push)

## Fase 4: Outras sociedades

- [x] Cadastro de nova sociedade por link de uso único (`create-org-invite`): quem abre cria a sociedade, o login e a senha e vira presidente; primeiros passos incluem "Acesso da diretoria"
- [ ] Tela de administrador da plataforma para gerar os links de criação (hoje é por script)
- [ ] Publicação do app OAuth do Google (verificação da marca)
- [ ] Notificações de atividades
- [ ] Visão consolidada da Federação (avaliar)

## Visual e UX

Premissa: quem usa pode ter pouca intimidade com tecnologia. Interface amigável e didática, menus à vista e atalhos entre as funções.

### Base

- [x] DaisyUI 5 com tema próprio (cores com sentido fixo: verde entrada/pago, vermelho saída/atraso, âmbar aviso)
- [x] Botões e caixas de marcação no visual do daisyUI por padrão; o botão de envio do formulário é o principal; `data-bare` para célula ou ícone
- [x] Menu agrupado no topo por assunto (Início, Dinheiro, Pessoas, Atividades, Relatório anual, Configurações), com as telas do assunto logo abaixo, sem menu escondido
- [x] Ano único no topo, valendo para todas as telas; aviso destacado com "Voltar para o ano atual" quando outro ano está escolhido; guardado só na aba
- [x] Diretoria de anos anteriores só para consulta (incluir e remover só no ano atual e no eleito)
- [x] Confirmação na própria página (no lugar da janela do navegador), com Cancelar em foco e botão que diz a ação
- [x] Avisos de sucesso (pagamento registrado, pagamento desfeito)
- [x] Página sem rolagem lateral no celular (tabelas largas rolam dentro do quadro)
- [x] Endereços das telas em português (ex.: `/sociedades/…/caixa`, `/pessoas/nova`, `/entrar`, `?mes=11`); os antigos em inglês redirecionam para os novos

### Reforma visual (`docs/guia-visual.md`)

- [x] Base de tema: fundo cinza até o fim da janela, campos com o visual do daisyUI, links com cara de botão sem sublinhado; ícones Lucide
- [x] Ajuda numa gaveta à direita (fecha com Esc, clique fora ou X; o foco volta ao botão), no lugar da coluna lateral
- [x] Topo numa faixa só (app, sociedade, ano, sair); abas dos assuntos com ícone, rolando na horizontal no celular
- [x] Componentes de página: cabeçalho com uma frase de explicação e ajuda sempre no mesmo lugar, campo com dica, carregando, estado vazio com botão, números de resumo
- [x] Formulários em cartão com grupos de campos e duas colunas (Parâmetros do ano, Pessoa, Atividade, ficha pública, entrar)
- [x] Lista + cadastro lado a lado (Contas, Diretoria, Verbas com barra de execução)
- [x] Caixa: filtros com setas de mês, números de resumo, cabeçalho fixo da tabela, Transferir e Dividir em janela, aviso do saldo inicial
- [x] Contribuições: cabeçalho e nome do sócio fixos ao rolar, Registrar pagamento e detalhe do pagamento em janela, situação em selo
- [x] Demais telas (Pessoas, Importar, Fichas, ACI, Histórico, Relatório, Início, Área do sócio, Atividades) no mesmo padrão; sem cores fixas fora do tema

### Próximos passos

- [x] Início com pendências (fichas, atrasos, mês com lançamentos não fechado, saídas sem comprovante, ACI, parâmetros do próximo ano no último trimestre), cada uma com botão para resolver; ações rápidas; números do ano; próximas atividades
- [x] Primeiros passos para sociedade nova (parâmetros, contas, pessoas, primeiro lançamento), com o próximo passo destacado; some quando tudo estiver feito
- [x] Atalhos entre funções: na ficha da pessoa, contribuições e atividades do ano com "Registrar pagamento"; em Contribuições, o nome leva à ficha e o pagamento tem "Ver no Caixa" (abre no mês); na atividade, "Lançar gasto ou entrada desta atividade" (Lançamento rápido já com a atividade)
- [x] Explicação de uma frase abaixo do título de cada tela
- [x] Avisos de sucesso nas demais ações (lançamentos excluídos, mês fechado/reaberto, comprovantes, contas, pessoas, vínculo, atividades, presença, verbas, fichas, diretoria, parâmetros, textos do relatório)
- [x] Textos dos botões com verbo + objeto ("Cadastrar pessoa", "Salvar atividade", "Salvar parâmetros de 2026", "Copiar link"...); siglas explicadas onde aparecem (ACI, CSV, LGPD)
- [x] Lançamento rápido do Caixa pensado para o celular (Entrada/Saída, valor, descrição, categoria, data e conta numa tela só; foto do comprovante depois de lançar), com atalho no topo do Início
- [x] Caixa em cartões no celular (mesmos campos editáveis ao toque, menu Ações e comprovantes; botão "Novo lançamento" abre o Lançamento rápido)
- [x] Filtros por coluna no Caixa (descrição, categoria, entrada/saída, conta, pessoa, atividade, verba, comprovante; "sem pessoa/atividade/verba"), com total do filtrado e "Limpar filtros"; no celular, em bloco recolhível
- [ ] Teste com 2 ou 3 pessoas da diretoria (registrar mensalidade, lançar despesa com comprovante, gerar relatório)

## Infra e qualidade (contínuo)

- [ ] CI rodando testes e typecheck
- [x] Dockerfiles com etapa de build separada (API em bundle, web com nginx)
- [x] Instância local no Docker com `bun run instance` (porta 8080, migrations automáticas) e `bun run dev` para tempo real
- [x] Backup do banco e comprovantes com conferência do arquivo, rotação (14) e restauração com modo de teste
- [ ] Agendar o backup diário (Agendador de Tarefas; comando no README) e apontar BACKUP_DIR para uma pasta fora do computador
- [ ] Deploy em servidor (definir onde hospedar)
- [ ] Política de privacidade (LGPD)
