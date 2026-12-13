import { createAdapters, type Adapters, type PodCloser } from "../../packages/adapters/src/index.ts";
import { BrandIdSchema, DEMO_BUILDING } from "../../packages/core/src/index.ts";
import { Hono } from "hono";
import { z } from "zod";
import { runBrandVisit } from "../../workers/brands.ts";
import { localCloser } from "../../workers/lifecycle.ts";
import { runPrompt } from "../../workers/prompt.ts";
import { ApiError, createService, type Service } from "./service.ts";
import { authRoutes, whoIs } from "./auth.ts";

const Qty = z.number().int().min(0).max(50);
const Id = z.string().min(1).max(80);
const How = {
  confirmation_token: z.string().min(1).max(500).optional(),
  method: z.enum(["card", "bilt", "saved"]).optional(),
  save_card: z.boolean().optional(),
  receipt_email: z.email().max(254).optional(),
};
const how = (b: {
  confirmation_token?: string;
  method?: "card" | "bilt" | "saved";
  save_card?: boolean;
  receipt_email?: string;
}) => ({
  token: b.confirmation_token,
  save_card: b.save_card,
  method: b.method,
  receipt_email: b.receipt_email,
});

export function createApp(load: () => Promise<Adapters> = createAdapters) {
  let ready: Promise<{ a: Adapters; s: Service; closer: PodCloser }> | undefined;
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
          closer,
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
  authRoutes(app, deps);
  app.use("/api/*", async (c, next) => {
    const { a, s } = await deps();
    // The member from the signed Bilt session; in BILT_MODE=mock, the sample resident. "" reads as signed out.
    const { user, locked } = await whoIs(a, c.req.header("cookie"));
    if (locked)
      return c.json({ error: { code: "locked", message: "Enter your passcode to open Pod.", retryable: false } }, 401);
    c.set("user", user);
    c.set("s", s);
    c.header("Cache-Control", "no-store");
    await next();
  });

  app.get("/api/home", async (c) => c.json(await c.var.s.home(c.var.user)));
  app.post("/api/me/email", async (c) => {
    const { email } = z.object({ email: z.string().trim().email().max(200) }).parse(await c.req.json());
    return c.json(await c.var.s.setEmail(c.var.user, email));
  });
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
    const b = z.object({ pod_id: Id, ...How }).parse(await c.req.json());
    return c.json(await c.var.s.makeWhole(c.var.user, b.pod_id, how(b)));
  });
  app.post("/api/cart/add-to-mine", async (c) => {
    const b = z.object({ pod_id: Id, ...How }).parse(await c.req.json());
    return c.json(await c.var.s.addToMine(c.var.user, b.pod_id, how(b)));
  });
  app.post("/api/cart/schedule", async (c) => {
    const b = z.object({ window: Id, ...How }).parse(await c.req.json());
    return c.json(await c.var.s.schedule(c.var.user, b.window, how(b)));
  });
  app.post("/api/cart/checkout-alone", async (c) => {
    const b = z.object({ ...How }).parse(await c.req.json());
    return c.json(await c.var.s.checkoutAlone(c.var.user, how(b)));
  });
  app.get("/api/payments/config", async (c) => c.json(await c.var.s.paymentConfig(c.var.user)));
  app.post("/api/prompt", async (c) => {
    const { text, auto } = z
      .object({ text: z.string().trim().min(1).max(500), auto: z.boolean().default(false) })
      .parse(await c.req.json());
    return c.json(await c.var.s.prompt(c.var.user, text, auto));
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
        z.strictObject({ store: BrandIdSchema, query: z.string().trim().min(1).max(120).optional() }),
      ])
      .parse(await c.req.json());
    return c.json(await c.var.s.visitBrand(c.var.user, ask));
  });
  app.post("/api/brands/:id/checkout", async (c) => {
    const shop = BrandIdSchema.parse(c.req.param("id"));
    const b = z.object({ ...How }).parse(await c.req.json());
    return c.json(await c.var.s.checkoutAlone(c.var.user, how(b), shop));
  });
  app.get("/api/brands/visits/:id", async (c) => c.json(await c.var.s.brandVisit(c.var.user, c.req.param("id"))));
  app.post("/api/brands/visits/:id/add", async (c) => {
    const b = z.object({ source_url: z.string().max(500), option_id: Id }).parse(await c.req.json());
    return c.json(await c.var.s.addFromBrand(c.var.user, c.req.param("id"), b.source_url, b.option_id));
  });
  app.get("/api/carts", async (c) => c.json(await c.var.s.carts(c.var.user)));
  app.get("/api/pods/mine", async (c) => c.json(await c.var.s.myPods(c.var.user)));
  app.get("/api/orders/:pod_id", async (c) => c.json(await c.var.s.order(c.var.user, c.req.param("pod_id"))));
  /**
   * Local demo only: close one of the member's building carts now instead of at its deadline. Off unless the data is
   * in memory, no AWS workflow is set up, and the request comes from this machine.
   */
  app.post("/api/dev/close/:pod_id", async (c) => {
    const { a, closer } = await deps();
    const host = (c.req.header("x-forwarded-host") ?? new URL(c.req.url).host).split(":")[0];
    if (a.cfg.DATA_MODE !== "mock" || a.closer || !["localhost", "127.0.0.1"].includes(host ?? ""))
      return c.json({ error: { code: "not_found", message: "Not found", retryable: false } }, 404);
    const m = await a.store.getMember(c.var.user);
    if (!m) throw new ApiError(401, "signed_out", "Sign in to continue.");
    const pod_id = c.req.param("pod_id");
    if (!(await a.store.getPod(m.building_hash, pod_id))) throw new ApiError(404, "not_found", "No such cart.");
    await closer.closeNow({ building_hash: m.building_hash, pod_id, force: true });
    return c.json({ ok: true, closing: pod_id, watch: `/orders/${pod_id}` });
  });
  /** Sends the member to Bilt to pay for their own share. A full page load, so the one-time link is never in our JSON. */
  app.get("/api/orders/:pod_id/pay-bilt", async (c) => {
    const pod_id = c.req.param("pod_id");
    const back = `/orders/${encodeURIComponent(pod_id)}`;
    try {
      return c.redirect((await c.var.s.biltPayUrl(c.var.user, pod_id)) ?? back);
    } catch (e) {
      if (e instanceof ApiError) throw e;
      console.error("Bilt pay link failed:", (e as Error).message);
      return c.redirect(`${back}?bilt=unreachable`);
    }
  });
  /** The "Add to Bilt balance" preview: off to Bilt's staging checkout. A full page load, like pay-bilt. */
  app.get("/api/bilt-balance/start", async (c) => {
    const q = z
      .object({
        amount: z.coerce.number().int().min(1).max(1_000_00),
        store: Id.optional(),
        pod: Id.optional(),
        window: Id.optional(),
        alone: z.literal("1").optional(),
      })
      .parse(c.req.query());
    const target = q.pod
      ? { pod_id: q.pod }
      : q.window
        ? { window: q.window }
        : q.alone
          ? { alone: true as const }
          : undefined;
    try {
      return c.redirect(await c.var.s.openBalance(c.var.user, q.amount, q.store, target));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw e;
      console.error("Bilt balance preview failed:", (e as Error).message);
      return c.redirect("/bilt-balance/unreachable");
    }
  });
  app.post("/api/bilt-balance/:id/finish", async (c) =>
    c.json(await c.var.s.finishBalance(c.var.user, c.req.param("id"))),
  );
  app.get("/api/savings", async (c) => c.json(await c.var.s.savings(c.var.user)));
  app.all("*", (c) => c.json({ error: { code: "not_found", message: "Not found", retryable: false } }, 404));
  return Object.assign(app, {
    service: async () => (await deps()).s,
    /** "" when signed out or locked, so the live socket only serves an open session. */
    userFor: async (req: Request) => {
      const { user, locked } = await whoIs((await deps()).a, req.headers.get("cookie"));
      return locked ? "" : user;
    },
  });
}
