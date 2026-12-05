# Uma pasta por assunto, com o mesmo nome no API, no web e no shared

Os três pacotes de código se organizam pelos assuntos do GLOSSARY, não por tipo de arquivo. A pasta tem o mesmo nome em todos: `cash`, `people`, `fees`, `elections`, `org`, `board`, `activities`, `grants`, `aci` e `report`. Para entender ou mudar um assunto, basta abrir a pasta dele em cada pacote.

O que fica fora das pastas de assunto:

- a infraestrutura, em `platform/` no API e em `app/` no web, que também guarda a moldura e o cliente da API;
- o que não é de assunto nenhum: `components/` no web, e `money`, `format`, `csv`, `refusals` e `calendar` no shared.

Convenções dentro das pastas:

- **API:** o adapter HTTP é `<nome>.routes.ts`, ao lado do module do assunto, e só exporta as suas rotas (um teste confere). `<nome>.routes.ts` chama `<nome>.ts`, onde ficam a consulta, a regra e a gravação (ADR 0005).
- **Web:** cada pasta tem `routes.ts`, com as telas, a ajuda e os parâmetros de busca, e `help.ts`. O `router.tsx` só junta as rotas.
- **Shared:** cada pasta tem `schemas.ts`, com o formato da entrada. O `index.ts` continua exportando tudo por `@sm/shared`.

Um mesmo nome de arquivo nas três camadas indica o mesmo conceito. Por exemplo, `cash-book` existe no shared, onde é puro, e no API, onde lê o banco.

## Considered Options

- **Pastas por tipo** (`routes/`, `help/`, `components/`, um `schemas.ts` único): era o desenho anterior. Os módulos novos iam se acumulando soltos na raiz, e entender um assunto exigia abrir de 6 a 20 arquivos em 5 pastas.
- **Fatia vertical num pacote por assunto**: juntaria API, web e regra num lugar só, mas quebraria o cliente tipado (`hc`) e os pacotes de workspace que o projeto já usa.
