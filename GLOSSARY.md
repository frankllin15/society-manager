# Gestão da Sociedade

Gestão de uma sociedade (associação): sócios, diretoria, caixa, contribuições, verbas, atividades e eleições.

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

**Fechamento de mês**:
O congelamento de um mês do Caixa: nenhum **Lançamento** daquele mês pode ser criado, alterado, excluído ou ter suas ligações (**Verba**, **Atividade**) mudadas até o mês ser reaberto.
_Avoid_: mês travado, conciliação
