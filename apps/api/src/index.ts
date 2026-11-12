import { app } from "./app";

export default { port: Number(process.env.API_PORT ?? 3000), fetch: app.fetch };
