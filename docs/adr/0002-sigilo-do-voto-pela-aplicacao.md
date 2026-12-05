# O sigilo do voto é garantido pela aplicação, não pelo banco

A votação é da assembleia de uma sociedade local, e o usuário decidiu que o sigilo não é um requisito forte. Basta que nenhuma tela nem resposta da API ligue eleitor a voto. Como no SisVoto:

- o voto e o comparecimento ficam em tabelas separadas, e o voto não tem data nem eleitor;
- enquanto o escrutínio está aberto, a API mostra só "N de M presentes votaram" e quem falta, nunca a contagem;
- votar não entra no Histórico nem no registro da eleição.

Não é objetivo esconder esse vínculo de quem tem acesso direto ao banco. As linhas antigas e o WAL do Postgres guardam a ordem das gravações. Também ficou aceito que a mesa, que vê os códigos e quem falta votar, pode votar no lugar de um ausente, como no SisVoto.
