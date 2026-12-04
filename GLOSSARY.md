# Gestão da Sociedade

Gestão de uma sociedade (associação): sócios, diretoria, caixa, contribuições, verbas, atividades e eleições.

## Sociedade

**Histórico**:
Registro de quem criou, alterou ou excluiu o quê na **Sociedade**, e quando. Toda alteração feita pela Diretoria entra nele, exceto a condução da Eleição pela **Mesa**, que fica no registro da própria Eleição; voto não entra.
_Avoid_: log, auditoria

## Caixa

**Lançamento** (entry):
Uma entrada ou saída de dinheiro em uma **Conta** da **Sociedade**, com data, valor e categoria.
_Avoid_: transação, transaction, movimento

**Origem do lançamento** (origin):
Quem criou o **Lançamento** e, por isso, onde ele pode ser alterado: manual (no Caixa), **Transferência**, Mensalidade/Anuidade ou ACI.
_Avoid_: tipo, categoria gerenciada

**Transferência**:
Dois **Lançamentos** ligados, uma saída de uma **Conta** e uma entrada em outra, que se criam, alteram e excluem juntos.
_Avoid_: movimentação entre contas

**Saldo inicial**:
Quanto a **Sociedade** tinha nas Contas no começo do ano, como decidido em plenária. Quando não foi cadastrado, conta como zero e as telas avisam.
_Avoid_: saldo de abertura

**Saldo**:
O **Saldo inicial** mais as entradas e menos as saídas de todos os **Lançamentos** do ano até uma **Data de corte**, com **Transferências** e **Dinheiro de terceiros**.
_Avoid_: caixa, disponível

**Resultado**:
Entradas menos saídas de um período, sem **Transferências** e sem **Dinheiro de terceiros**.
_Avoid_: lucro, superávit

**Dinheiro de terceiros**:
Dinheiro que só passa pelas Contas em nome de outra pessoa ou instituição. Conta no **Saldo**, não no **Resultado**.

**Data de corte**:
A data até a qual os **Lançamentos** contam num número do Caixa. Se ninguém escolhe outra, é hoje no ano atual e 31 de dezembro nos outros anos.

**Fechamento de mês**:
O congelamento de um mês do Caixa: nenhum **Lançamento** daquele mês pode ser criado, alterado, excluído ou ter suas ligações (**Verba**, **Atividade**) mudadas até o mês ser reaberto.
_Avoid_: mês travado, conciliação

## Eleição

**Cargo** (office):
Uma posição a preencher numa Eleição, com a sua regra de maioria (absoluta ou simples). Pode corresponder a um cargo da Diretoria.
_Avoid_: posição, vaga

**Elegível**:
Eleitor que pode ser votado e ainda não foi eleito para outro **Cargo** da mesma Eleição.

**Indicação** (nomination):
Os eleitores presentes sugerem, pelo celular, nomes para um **Cargo**. É opcional por Cargo; sem ela, todos os **Elegíveis** concorrem.
_Avoid_: candidatura

**Aceite**:
A resposta do indicado (aceitou, declinou ou sem resposta), registrada pela **Mesa**. Só quem aceitou entra na cédula; quem declinou não pode ser confirmado no Cargo.

**Escrutínio** (round):
Uma rodada de votação de um **Cargo**. São no máximo três; o 3º é só entre os **Finalistas** e por maioria simples.
_Avoid_: turno, rodada

**Finalistas**:
Os dois mais votados do 2º **Escrutínio** que ainda podem assumir; empatados em 2º lugar entram todos.

**Mesa**:
Quem conduz a Eleição: abre e fecha as **Etapas**, registra os **Aceites** e confirma o eleito. Quando ninguém vence pela regra no 3º Escrutínio (ou na maioria simples), a Mesa decide entre os candidatos.

**Etapa**:
O que está aberto para os eleitores votarem agora: as **Indicações** de um Cargo ou um **Escrutínio**. Só uma Etapa fica aberta por Eleição de cada vez.

## Pessoas

**Sócio**:
Pessoa que tem um **Vínculo** com a **Sociedade** numa data. Quem nunca teve Vínculo, ou já saiu, é "não sócio".
_Avoid_: membro, associado

**Vínculo** (membership):
O período em que uma pessoa é **Sócio** de um tipo (ativo ou cooperador): vale do dia em que entrou até o dia em que saiu. Mudar de tipo encerra um Vínculo e abre outro no mesmo dia.
_Avoid_: matrícula, filiação

**Sócio ativo**:
**Sócio** que vota e pode ser votado, deve a Mensalidade (ou Anuidade) e conta na ACI.

**Sócio cooperador**:
**Sócio** que colabora sem votar nem contribuir; o que ele der entra no Caixa como doação.

**Rol de sócios**:
Quem é **Sócio**, e de que tipo, numa data.

## Contribuições

**Contribuição**:
O que o **Sócio ativo** paga à **Sociedade**: Mensalidade ou Anuidade, conforme o modelo decidido para o ano. Pode ser que no ano não haja Contribuição.
_Avoid_: taxa, cota

**Período**:
O que uma Contribuição paga: um mês, na Mensalidade, ou o ano inteiro, na Anuidade. Só conta Período em que a pessoa foi **Sócio ativo** em algum dia.

**Vencido**:
Período cuja Contribuição já devia ter sido paga: o mês vence no seu primeiro dia; a Anuidade, no primeiro mês em que a pessoa foi **Sócio ativo**.

**Em aberto**:
Período que a pessoa deve e ainda não pagou, **Vencido** ou não.

**Adimplência**:
Quantos Períodos **Vencidos** a pessoa pagou no ano: todos, metade ou mais, menos da metade ou nenhum.
_Avoid_: inadimplência como medida, pontualidade
