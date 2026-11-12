import type { AppType } from "@sm/api";
import { hc } from "hono/client";

export const api = hc<AppType>("/").api;
