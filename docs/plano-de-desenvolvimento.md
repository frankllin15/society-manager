# Plano de desenvolvimento

Plataforma para centralizar a gestão de sociedades internas: sócios, caixa, contribuições, ACI (Anuidade por Contribuição Individual) paga à Federação, atividades e relatórios de fim de ano. Começa pela UMP IPN e depois será oferecida a outras diretorias.

Acompanhamento das tarefas: [checklist.md](checklist.md).

Guia da reforma visual do app web: [guia-visual.md](guia-visual.md).

## Problema

Cada ano usou um formato diferente: formulário com planilha em 2023, documento Word mês a mês em 2025 e planilha com uma aba por sócio em 2026. Os mesmos problemas aparecem em todos:

- Nomes digitados à mão, então a mesma pessoa vira várias linhas e um pagamento de casal não se liga a cada sócio.
- Os meses pagos ficam num texto livre ("jan a jun", "anual"), e a adimplência é contada à mão.
- O saldo do ano anterior entra como receita, e o dinheiro de terceiros (como as doações do LAE) aumenta os totais.
- A verba do Conselho não tem saldo próprio.
- A estatística é preenchida à mão e os números não batem entre o rol e o relatório.

## Princípios

1. **Lançar uma vez só.** Totais, estatística, ACI e relatórios são calculados a partir dos lançamentos.
2. **A plataforma se explica sozinha.** Toda tela tem uma ajuda com o objetivo, o passo a passo e um glossário, para que o aprendizado não dependa de outra pessoa.
3. **Várias sociedades desde o início.** Todo dado pertence a uma organização (`organization_id`).
4. **A diretoria é um mandato.** Os cargos são ligados a um ano. Na troca de diretoria, as permissões mudam e o histórico fica.
5. **Pessoa é diferente de sócio.** Não sócios participam de atividades. O vínculo de sócio tem período (data de arrolamento e de desarrolamento).
6. **Dinheiro é auditável.** Toda alteração fica registrada, nada é apagado de verdade, e reabrir um mês fechado também fica registrado.
7. **Sem restrição por cargo.** Todo membro da diretoria pode fazer todas as ações. O controle vem do histórico, que registra quem fez cada alteração.

## Regras de negócio

| Tema                                       | Regra                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contribuição dos sócios                    | Escolhida por ano, nos Parâmetros: **mensalidade** (valor fixo por mês; um pagamento pode cobrir vários meses), **anuidade** (um pagamento por ano, igual ao valor da ACI por sócio) ou **sem cobrança**. Só o sócio ativo contribui.                                                                     |
| Cooperador                                 | Não paga mensalidade. Se pagar, o valor é lançado como doação.                                                                                                                                                                                                                                            |
| ACI (Anuidade por Contribuição Individual) | Valor pago à Federação: percentual do salário mínimo por sócio, arredondado ao real mais próximo (R$ 32,42 → R$ 32,00) antes de multiplicar, definido a cada ano (3% em 2023, 2% em 2026). A diretoria escolhe a base: só os ativos que contribuíram, ou todos os ativos. Pode haver auxílio do Conselho. |
| Confirmação da ACI                         | Simulado → confirmado (grava base, quantidade, % e salário mínimo e gera o lançamento de saída) → desfeito (o lançamento sai do Caixa; serve para confirmação feita por engano). Os sócios contados são os ativos na data de referência; "contribuíram" = pagaram algum período no ano.                   |
| Contas                                     | Somente conta bancária ou dinheiro em espécie.                                                                                                                                                                                                                                                            |
| Dinheiro de terceiros                      | É marcado no lançamento e fica fora do resultado.                                                                                                                                                                                                                                                         |
| Relatórios                                 | São gerados com uma data de corte, porque o relatório é apresentado na 3ª Plenária, antes do fim do ano.                                                                                                                                                                                                  |

## Stack

- Monorepo com workspaces do **Bun**, em **TypeScript**.
- `apps/web`: **React** com TanStack Router, Query e Table, estilizado com **Tailwind CSS** (v4, plugin do Vite).
- `apps/api`: **Hono** no Bun, com cliente tipado (`hc`).
- `packages/db`: **Drizzle** sobre **Postgres**.
- `packages/shared`: regras de negócio puras, com testes.
- Login com **Better Auth** (link no e-mail e organizações com cargos).
- Comprovantes guardados num provedor configurável por sociedade: **Google Drive** (escopo `drive.file`) ou local/MinIO.
- **Docker** Compose para o ambiente.
- Convenções: código em inglês; comentários e textos da interface em português.

## Módulos

| Módulo        | Resumo                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Cadastro      | A ficha é preenchida por link pelo próprio sócio e aprovada pela diretoria. Dados sensíveis só são vistos pela diretoria.               |
| Caixa         | Visualização em tabela, estilo planilha, com edição na célula. Contas, transferências, comprovantes, filtros, totais e saldo acumulado. |
| Mensalidades  | Pagamento ligado aos meses que cobre e painel de adimplência.                                                                           |
| Verbas        | Verba do Conselho com valor aprovado, recebido, gasto e devolvido.                                                                      |
| ACI           | Simulação das duas bases, confirmação e desfazer.                                                                                       |
| Atividades    | Calendário, registro do que aconteceu, presença (sócios e não sócios), quem ministrou e gastos ligados.                                 |
| Relatórios    | Relatório de atividades, relatório financeiro e estatística, exportados em PDF e DOCX.                                                  |
| Área do sócio | O sócio vê as próprias mensalidades, o calendário e atualiza o cadastro. Notificações ficam para o futuro.                              |

## Fases

| Fase                 | Entrega                                                                                                                                                                                             | Meta                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 0. Esqueleto         | Monorepo, banco, API, web e padrão de ajuda                                                                                                                                                         | Concluída                                               |
| 1. MVP               | Login e mandatos, isolamento por sociedade, pessoas e sócios, ficha por link, caixa em tabela com comprovantes, mensalidades, parâmetros do ano, histórico de alterações, importação do rol de 2026 | Diretoria de 2027 usando a partir de janeiro            |
| 2. Gestão completa   | Atividades, verbas, ACI e os três relatórios                                                                                                                                                        | Relatório de 2027 gerado pela plataforma na 3ª Plenária |
| 3. Área do sócio     | Acesso do sócio e calendário                                                                                                                                                                        | Sócios acompanham a própria situação                    |
| 4. Outras sociedades | Cadastro de novas sociedades, notificações, visão da Federação                                                                                                                                      | Oferecer a outras diretorias                            |

## Riscos e pendências

- Enquanto o app OAuth do Google estiver em modo de teste, os tokens expiram em 7 dias e o limite é de 100 usuários. Para outras sociedades usarem, é preciso publicar o app e passar pela verificação da marca.
- O isolamento por sociedade precisa estar pronto antes de qualquer rota que leia dados.
- Antes da importação, os nomes dos dados históricos (2023 a 2026) precisam ser conferidos para eliminar duplicidades.

## Fontes analisadas

- Rol e Estatística Sócios UMP IPN 2026 (planilha)
- Movimentações financeiras UMP IPN 2023 (planilha de respostas do formulário)
- Relatório Financeiro UMP 2025 (documento)
- Relatório de Atividades UMP 2026 (documento)
