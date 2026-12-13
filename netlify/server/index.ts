import { getWebSockets, onShutdown, upgradeWebSocket, type Config } from "@netlify/server";
import { createApp } from "./app.ts";
import { createLive } from "./live.ts";

const app = createApp();
async function live(req: Request) {
  if (req.headers.get("upgrade") !== "websocket")
    return new Response("Connect with a WebSocket client", { status: 426 });
  // Browsers let any site open a socket here, so only accept our own pages.
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? new URL(req.url).host;
  if (origin && new URL(origin).hostname !== host.split(":")[0]) return new Response("wrong origin", { status: 403 });
  const user = await app.userFor(req);
  if (!user) return new Response("signed out", { status: 401 });
  const service = await app.service();
  const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });
  const l = createLive(service, user, socket);
  const timer = setInterval(() => void l.tick(), 2_000);
  socket.onmessage = (e) => {
    l.receive(String(e.data));
    void l.tick();
  };
  socket.onclose = () => clearInterval(timer);
  return response;
}
onShutdown(() => getWebSockets().forEach((s) => s.close(1012, "restarting")));
export default {
  fetch: (req: Request) => (new URL(req.url).pathname === "/ws" ? live(req) : app.fetch(req)),
};
export const config: Config = {
  path: ["/api/*", "/ws"],
  // Netlify's bundler leaves out the AWS SDK because Lambda provides it. Netlify Server doesn't, so ship it here.
  // Keep this a plain list: it is read without running the file.
  includedFiles: [
    "../../node_modules/@aws-sdk/**",
    "../../node_modules/@smithy/**",
    "../../node_modules/@aws/**",
    "../../node_modules/bowser/**",
    "../../node_modules/mnemonist/**",
    "../../node_modules/obliterator/**",
    "../../node_modules/tslib/**",
  ],
};
