import type { Config } from "@netlify/server";
import { createApp } from "./app.ts";

const app = createApp();
export default { fetch: (req: Request) => app.fetch(req) };
export const config: Config = { path: ["/api/*", "/ws"] };
