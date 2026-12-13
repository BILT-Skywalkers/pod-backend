import type { Adapters, BrandAsk, Plan } from "../packages/adapters/src/index.ts";
import {
  brand,
  brandLine,
  pickOption,
  type AgentId,
  type AgentStep,
  type BrandProduct,
  type CartLine,
  type PromptJob,
} from "../packages/core/src/index.ts";
import { bestFirst, findAtBrand } from "./brands.ts";

/** A browser is slow and costs money, so one request opens at most this many. */
const MAX_VISITS = 2;
const VISITS_PER_DAY = 120;

/**
 * Four agents: a planner splits the request, a grocer and a brand scout work side by side, and a checker decides what
 * may go in the cart. Everything waits there as "review". No agent can buy or pay for anything.
 */
export async function runPrompt(a: Adapters, job: PromptJob): Promise<PromptJob> {
  const { store, llm } = a;
  // Two agents report at once, so saves go one at a time and the last one written is always the newest.
  let saving: Promise<unknown> = Promise.resolve();
  const save = (change: Partial<PromptJob> = {}) => {
    Object.assign(job, change);
    const copy = structuredClone(job);
    return (saving = saving.then(() => store.putPrompt(copy)));
  };
  const agent = (id: AgentId, state: AgentStep["state"], note: string, change: Partial<PromptJob> = {}) => {
    const step = job.agents.find((s) => s.id === id);
    if (step) Object.assign(step, { state, note });
    else job.agents.push({ id, state, note });
    return save(change);
  };
  try {
    job.agents = []; // a second delivery starts over
    await agent("planner", "working", "Working out what you need", { stage: "planning" });
    const [catalog, cart] = await Promise.all([store.listProducts(), store.listCart(job.user_id)]);
    const byId = new Map(catalog.map((p) => [p.product_id, p]));
    const have = new Map(cart.map((l) => [l.product_id, l.qty]));
    // Bilt's Concierge would go first. It needs the member's Bilt sign-in, so it is off until that exists.
    const suggested = await a.concierge.suggest("", job.text);
    const plan: Plan = suggested.available
      ? { items: suggested.items.map((i) => ({ ...i, more: false })), brand_items: [], not_sold: [] }
      : await llm.plan(job.text);
    const count = plan.items.length + plan.brand_items.length;
    if (!count) {
      const note = plan.not_sold.length
        ? "Nobody here sells that yet. Try groceries, clothes from Buck Mason, or a bag or wallet from Bellroy."
        : "Tell me what you need, like “taco night for 4 and a slim black wallet”.";
      await agent("planner", "done", "Nothing to shop for", { stage: "done", note });
      return job;
    }
    await agent("planner", "done", `Split it into ${count} ${count === 1 ? "item" : "items"}`, { stage: "finding" });

    const grocer = async () => {
      if (!plan.items.length) return [];
      await agent("grocer", "working", `Matching ${plan.items.length} to the store's shelves`);
      const ids = await llm.match(
        plan.items,
        catalog.filter((p) => p.in_stock),
        [...have.keys()],
      );
      await agent("grocer", "done", `Found ${ids.filter(Boolean).length} of ${plan.items.length}`);
      return ids;
    };
    const scout = async () => {
      const found: { ask: BrandAsk; product: BrandProduct | null }[] = [];
      for (const [n, ask] of plan.brand_items.entries()) {
        const name = brand(ask.store).name;
        let product: BrandProduct | null = null;
        const day = new Date().toISOString().slice(0, 10);
        if (n < MAX_VISITS && (await store.takeQuota(`visit#${day}`, VISITS_PER_DAY))) {
          try {
            await agent("scout", "working", `Choosing what to open at ${name}`);
            const products = await findAtBrand(
              a,
              { store: ask.store, query: ask.query, url: null, want: 2 },
              {
                watching: async (watch_url) =>
                  void (await agent("scout", "working", `Reading ${name}'s pages`, { watch_url })),
              },
            );
            product = (await bestFirst(a, ask.query, products))[0] ?? null;
          } catch (e) {
            // The groceries are still worth having.
            console.error("scout failed", job.prompt_id, ask.store, e instanceof Error ? e.message : e);
          }
        }
        found.push({ ask, product });
      }
      if (found.length) {
        const n = found.filter((f) => f.product).length;
        await agent("scout", n ? "done" : "failed", `Found ${n} of ${found.length}`, { watch_url: null });
      }
      return found;
    };
    const [ids, scouted] = await Promise.all([grocer(), scout()]);

    await agent("checker", "working", "Checking stock and prices", { stage: "checking" });
    const wanted = new Map<string, number>();
    const missing = [...plan.not_sold];
    const already: string[] = [];
    plan.items.forEach((item, n) => {
      const p = ids[n] ? byId.get(ids[n]) : undefined;
      if (!p?.in_stock) missing.push(item.query);
      else if (have.has(p.product_id) && !item.more) already.push(p.name);
      else wanted.set(p.product_id, Math.min(12, (wanted.get(p.product_id) ?? 0) + item.qty));
    });
    const at = Date.now() + (await store.getClockOffset());
    const added_at = (n: number) => new Date(at + n).toISOString();
    const lines: CartLine[] = [...wanted].map(([product_id, qty], n) => ({
      product_id,
      qty: qty + (have.get(product_id) ?? 0),
      unit_price_cents: byId.get(product_id)!.price_cents,
      state: "review",
      added_by: "agent",
      added_at: added_at(n),
    }));
    const added = lines.map((l) => byId.get(l.product_id)!.name);
    for (const { ask, product } of scouted) {
      if (!product) {
        missing.push(ask.query);
        continue;
      }
      const line = brandLine(product, pickOption(product, ask.option), {
        state: "review",
        added_by: "agent",
        added_at: added_at(lines.length),
      });
      if (have.has(line.product_id)) already.push(product.name);
      else {
        lines.push(line);
        added.push(product.name);
      }
    }
    await Promise.all(lines.map((l) => store.putCartLine(job.user_id, l)));
    await agent("checker", "done", added.length ? "Ready for you to review" : "Nothing new to add", {
      stage: "done",
      added,
      missing,
      already: [...new Set(already)],
    });
  } catch (e) {
    console.error("prompt failed", job.prompt_id, e instanceof Error ? e.message : e);
    for (const s of job.agents) if (s.state === "working") s.state = "failed";
    await save({
      stage: "failed",
      watch_url: null,
      note: "I couldn't do that just now. Try again, or search for the items.",
    });
  }
  return job;
}
