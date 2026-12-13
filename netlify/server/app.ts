import { createAdapters, type Adapters } from "../../packages/adapters/src/index.ts";
import { BrandIdSchema, DEMO_BUILDING, DEMO_USER_ID } from "../../packages/core/src/index.ts";
import { Hono } from "hono";
import { z } from "zod";
import { localCloser } from "../../workers/lifecycle.ts";
import { runBrandVisit } from "../../workers/brands.ts";
import { runPrompt } from "../../workers/prompt.ts";
import { ApiError, createService, type Service } from "./service.ts";

const Qty = z.number().int().min(0).max(50);
const Id = z.string().min(1).max(80);
const Token = z.string().min(1).max(500).optional();

export function createApp(load: () => Promise<Adapters> = createAdapters) {
  let ready: Promise<{ a: Adapters; s: Service }> | undefined;
  const deps = () =>
    (ready ??= load().then(
      async (a) => {
        const closer = a.closer ?? localCloser(a);
        // The in-memory demo starts with open carts, so they need closing too. DynamoDB's are scheduled by the seed.
        if (a.cfg.DATA_MODE === "mock")
          for (const p of await a.store.listPods(DEMO_BUILDING.hash))
            await closer.schedule(p, new Date(Date.parse(p.closes_at) - (await a.store.getClockOffset())));
        return {
          a,
          s: createService(
            a,
            closer,
            (j) => void runPrompt(a, j),
            (j) => void runBrandVisit(a, j),
          ),
        };
      },
      (e) => {
        ready = undefined;
        throw e;
      },
    ));
  const app = new Hono<{ Variables: { user: string; s: Service } }>();

  app.onError((e, c) => {
    if (e instanceof ApiError)
      return c.json({ error: { code: e.code, message: e.message, retryable: e.retryable } }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return c.json({ error: { code: "bad_request", message: "That request wasn't valid.", retryable: false } }, 400);
    console.error(e);
    return c.json(
      { error: { code: "internal", message: "Something went wrong. Please try again.", retryable: true } },
      500,
    );
  });
  app.get("/api/health", async (c) => {
    const { cfg, store } = (await deps()).a;
    const modes = Object.fromEntries(Object.entries(cfg).filter(([k]) => k.endsWith("_MODE")));
    return c.json({ ok: true, products: (await store.listProducts()).length, modes });
  });
  app.use("/api/*", async (c, next) => {
    const { s } = await deps();
    // Until Bilt sign-in is live, everyone is the demo member. createAdapters refuses BILT_MODE=live until then.
    c.set("user", DEMO_USER_ID);
    c.set("s", s);
    c.header("Cache-Control", "no-store");
    await next();
  });

  app.get("/api/home", async (c) => c.json(await c.var.s.home(c.var.user)));
  app.get("/api/search", async (c) => c.json(await c.var.s.search(c.req.query("q") ?? "", c.req.query("category"))));
  app.get("/api/categories/:slug", async (c) => c.json(await c.var.s.search("", c.req.param("slug"))));
  app.get("/api/cart", async (c) => c.json(await c.var.s.cart(c.var.user)));
  app.post("/api/cart/items", async (c) => {
    const b = z.object({ product_id: Id, qty: Qty.min(1).default(1) }).parse(await c.req.json());
    return c.json(await c.var.s.addItem(c.var.user, b.product_id, b.qty));
  });
  app.patch("/api/cart/items/:id", async (c) =>
    c.json(await c.var.s.setItem(c.var.user, c.req.param("id"), z.object({ qty: Qty }).parse(await c.req.json()).qty)),
  );
  app.delete("/api/cart/items/:id", async (c) => c.json(await c.var.s.setItem(c.var.user, c.req.param("id"), 0)));
  app.post("/api/cart/keep-all", async (c) => c.json(await c.var.s.keepAll(c.var.user)));
  app.get("/api/cart/matches", async (c) => c.json(await c.var.s.matches(c.var.user)));
  app.post("/api/cart/make-whole", async (c) => {
    const b = z.object({ pod_id: Id, confirmation_token: Token }).parse(await c.req.json());
    return c.json(await c.var.s.makeWhole(c.var.user, b.pod_id, b.confirmation_token));
  });
  app.post("/api/cart/schedule", async (c) => {
    const b = z.object({ window: Id, confirmation_token: Token }).parse(await c.req.json());
    return c.json(await c.var.s.schedule(c.var.user, b.window, b.confirmation_token));
  });
  app.post("/api/cart/checkout-alone", async (c) => {
    const b = z.object({ confirmation_token: Token }).parse(await c.req.json());
    return c.json(await c.var.s.checkoutAlone(c.var.user, b.confirmation_token));
  });
  app.get("/api/payments/config", async (c) => c.json(await c.var.s.paymentConfig(c.var.user)));
  app.post("/api/prompt", async (c) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(500) }).parse(await c.req.json());
    return c.json(await c.var.s.prompt(c.var.user, text));
  });
  app.get("/api/prompts/:id", async (c) => c.json(await c.var.s.promptStatus(c.var.user, c.req.param("id"))));
  app.post("/api/cart/items/:id/option", async (c) => {
    const { option_id } = z.object({ option_id: Id }).parse(await c.req.json());
    return c.json(await c.var.s.chooseOption(c.var.user, c.req.param("id"), option_id));
  });
  app.get("/api/brands", (c) => c.json({ brands: c.var.s.brands() }));
  app.post("/api/brands/visits", async (c) => {
    const ask = z
      .union([
        z.strictObject({ url: z.string().min(1).max(500) }),
        z.strictObject({ store: BrandIdSchema, query: z.string().trim().min(1).max(120) }),
      ])
      .parse(await c.req.json());
    return c.json(await c.var.s.visitBrand(c.var.user, ask));
  });
  app.get("/api/brands/visits/:id", async (c) => c.json(await c.var.s.brandVisit(c.var.user, c.req.param("id"))));
  app.post("/api/brands/visits/:id/add", async (c) => {
    const b = z.object({ source_url: z.string().max(500), option_id: Id }).parse(await c.req.json());
    return c.json(await c.var.s.addFromBrand(c.var.user, c.req.param("id"), b.source_url, b.option_id));
  });
  app.get("/api/pods/mine", async (c) => c.json(await c.var.s.myPods(c.var.user)));
  app.get("/api/orders/:pod_id", async (c) => c.json(await c.var.s.order(c.var.user, c.req.param("pod_id"))));
  app.get("/api/savings", async (c) => c.json(await c.var.s.savings(c.var.user)));
  app.all("*", (c) => c.json({ error: { code: "not_found", message: "Not found", retryable: false } }, 404));
  return Object.assign(app, { service: async () => (await deps()).s });
}
