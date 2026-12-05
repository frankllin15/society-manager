// Uso: bun run tunnel   Sobe a instância com o túnel nomeado da Cloudflare, no domínio próprio (PUBLIC_URL e TUNNEL_TOKEN no .env).
// A URL é fixa: rodar de novo só atualiza o app (web e API) com o código atual.
const { PUBLIC_URL, TUNNEL_TOKEN } = process.env;
if (!TUNNEL_TOKEN || !PUBLIC_URL?.startsWith("https://")) {
  console.error("Túnel NÃO iniciado: defina TUNNEL_TOKEN e PUBLIC_URL (https://...) no .env (veja o README).");
  process.exit(1);
}
const run = Bun.spawnSync(
  ["docker", "compose", "--profile", "full", "--profile", "tunnel", "up", "-d", "--build", "--remove-orphans"],
  {
    stdout: "inherit",
    stderr: "inherit",
  },
);
if (run.exitCode !== 0) {
  console.error("Túnel NÃO iniciado: docker compose up falhou");
  process.exit(1);
}
console.log(`Instância publicada em ${PUBLIC_URL}`);
