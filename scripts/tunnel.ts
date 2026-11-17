// Uso: bun run tunnel   Sobe a instância com o túnel rápido da Cloudflare e mostra o endereço público.
// A URL do túnel muda a cada reinício; aqui ela é lida do log e passada para a API (links dos e-mails).
// Rodar de novo atualiza o app (web e API) com o código atual e mantém o túnel, e portanto a URL.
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
  // O túnel fica fora do primeiro "up": junto com o web, o Compose o recriaria e a URL mudaria a cada atualização.
  compose(["up", "-d", "--build", "--remove-orphans", "postgres", "web"]);
  // Só liga se estiver parado: sem --no-recreate o Compose o recria por o web ter sido recriado, e a URL muda.
  // shortcut: mudança na config do túnel (ex.: versão da imagem) só vale após "docker compose --profile tunnel rm -sf tunnel" (rm, não stop: o log do container velho guardaria a URL antiga).
  compose(["up", "-d", "--no-deps", "--no-recreate", "tunnel"]);
  let url: string | undefined;
  // O log guarda as URLs de reinícios anteriores do mesmo container: a última é a que vale.
  for (let i = 0; i < 60 && !url; i++) {
    url = compose(["logs", "tunnel"]).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g)?.at(-1);
    if (!url) await Bun.sleep(1000);
  }
  if (!url) throw new Error("o túnel não informou o endereço em 60 s (veja: docker compose logs tunnel)");
  compose(["up", "-d", "--build", "api"], { PUBLIC_URL: url });
  console.log(`Instância publicada em ${url}`);
} catch (err) {
  console.error(`Túnel NÃO iniciado: ${(err as Error).message}`);
  process.exit(1);
}
