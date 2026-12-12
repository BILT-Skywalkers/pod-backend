import { createAdapters, type Adapters } from "@pod/adapters";
import { Hono } from "hono";

export function createApp(load: () => Promise<Adapters> = createAdapters) {
  let adapters: Promise<Adapters> | undefined;
  const deps = () => (adapters ??= load());
  const app = new Hono();
  app.onError((e, c) => {
    console.error(e);
    return c.json(
      { error: { code: "internal", message: "Something went wrong. Please try again.", retryable: true } },
      500,
    );
  });
  app.get("/api/health", async (c) => {
    const { cfg, store } = await deps();
    const modes = Object.fromEntries(Object.entries(cfg).filter(([k]) => k.endsWith("_MODE")));
    return c.json({ ok: true, products: (await store.listProducts()).length, modes });
  });
  app.all("*", (c) => c.json({ error: { code: "not_found", message: "Not found", retryable: false } }, 404));
  return app;
}
