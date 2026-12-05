# A rota só traduz HTTP; cada assunto tem um module que lê, decide e grava

Na API, cada assunto se divide em três partes:

- **Rota** (`x.routes.ts`): valida a entrada, chama o module e responde. Não importa banco nem drizzle, e um teste confere isso.
- **Module do assunto** (`x.ts`): abre a transação, trava, consulta e grava com drizzle, registra no Histórico e recusa o pedido.
  - Leitura: `fn(orgId, ...)`.
  - Gravação: `fn(actor, input)`.
  - A recusa sai por `refuse` ou `notice`, que lançam a exceção e com isso desfazem a transação. O código da recusa e o seu texto na tela ficam juntos em `@sm/shared/refusals.ts`: `refuse` só aceita esses códigos, com os dados que cada um pede, e na web só o `apiError` traduz.
- **Regra pura** (`@sm/shared/<assunto>`): decide sobre dados já lidos e é testada sem banco, mesmo quando só a API a usa.

O modelo é o Caixa: `entries.routes.ts` só chama `entries.ts`.

## Considered Options

- **Repository e Service por entidade (DDD clássico)**: o repositório teria um único adapter, porque os testes rodam contra o Postgres local. Um service que só repassa chamadas para ele não passa no deletion test. O drizzle já faz o papel de linguagem de consulta.
- **Regra e consulta no handler** (o desenho anterior): 90% das chamadas ao banco estavam nas rotas, e nenhuma regra podia ser testada sem subir o app HTTP.
