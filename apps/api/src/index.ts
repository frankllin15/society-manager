import { app } from "./app";

// idleTimeout: o padrão do Bun (10 s) derrubaria as conexões SSE da votação entre um heartbeat e outro.
export default { port: Number(process.env.API_PORT ?? 3000), idleTimeout: 60, fetch: app.fetch };
