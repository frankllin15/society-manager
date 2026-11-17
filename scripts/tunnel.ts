// Uso: bun run tunnel   Sobe a instância com o túnel rápido da Cloudflare e mostra o endereço público.
// A URL do túnel muda a cada reinício; aqui ela é lida do log e passada para a API (links dos e-mails).
const compose = (args: string[], env?: Record<string, string>) => {
  const run = Bun.spawnSync(["docker", "compose", "--profile", "full", "--profile", "tunnel", ...args], {
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "inherit",
  });
  if (run.exitCode !== 0) throw new Error(`docker compose ${args.join(" ")} falhou`);
  return run.stdout.toString();
};

try {
  compose(["up", "-d", "--build", "--remove-orphans"]);
  let url: string | undefined;
  // O log guarda as URLs de reinícios anteriores do mesmo container: a última é a que vale.
  for (let i = 0; i < 60 && !url; i++) {
    url = compose(["logs", "tunnel"]).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g)?.at(-1);
    if (!url) await Bun.sleep(1000);
  }
  if (!url) throw new Error("o túnel não informou o endereço em 60 s (veja: docker compose logs tunnel)");
  compose(["up", "-d", "api"], { PUBLIC_URL: url });
  console.log(`Instância publicada em ${url}`);
} catch (err) {
  console.error(`Túnel NÃO iniciado: ${(err as Error).message}`);
  process.exit(1);
}
