# Tempo real da votação: o banco só avisa "mudou"

Na votação, mesa, telão e celulares precisam ver a mudança na hora. Toda escrita da eleição chama `pg_notify('election', '<id>:<tipo>')` dentro da própria transação, e o Postgres só entrega o aviso no COMMIT. Cada processo da API mantém um `LISTEN` e repassa o aviso pelas conexões SSE abertas daquela eleição. O aviso não leva dados: quem recebe busca de novo pelos mesmos GETs de sempre. Assim, a regra de acesso e o sigilo (escrutínio aberto sem contagem) continuam num lugar só, e um aviso perdido é corrigido pela próxima busca.

Há dois tipos de aviso:

- `stage` vai para todos e indica uma mudança que o celular mostra.
- `progress` vai só para a mesa e o telão e indica um voto ou indicação a mais.

O hub agrupa os avisos em no máximo um envio a cada 500 ms por conexão. Sem essa divisão, 50 votos com 50 celulares conectados virariam 2.500 GETs. Um polling de 30 s cobre API reiniciada e túnel caído.

## Considered Options

- **WebSocket**: o caminho é só do servidor para o cliente, e SSE basta.
- **Dados dentro do aviso**: repetiria a regra de acesso e de sigilo fora dos GETs, e o payload do NOTIFY tem limite de 8 KB.
- **`EventSource` no navegador**: não manda header, e o código do eleitor (`X-Voter-Code`) teria de ir na URL, onde aparece nos logs do nginx. O cliente lê o stream com `fetch`.
- **Trigger no banco**: a tabela de votos não tem `election_id`, e as escritas já passam por poucos pontos da aplicação.
