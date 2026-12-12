import type { Adapters } from "../packages/adapters/src/index.ts";
import type { PromptJob } from "../packages/core/src/index.ts";

/** Plans, maps and validates. Everything it adds waits in the cart as "review": it can't buy or pay for anything. */
export async function runPrompt(a: Adapters, job: PromptJob): Promise<PromptJob> {
  const { store, llm } = a;
  const step = async (change: Partial<PromptJob>) => void (await store.putPrompt(Object.assign(job, change)));
  try {
    await step({ stage: "planning" });
    const [catalog, cart] = await Promise.all([store.listProducts(), store.listCart(job.user_id)]);
    const byId = new Map(catalog.map((p) => [p.product_id, p]));
    // Bilt's Concierge would go first. It needs the member's Bilt sign-in, so it is off until that exists.
    const suggested = await a.concierge.suggest("", job.text);
    const items = suggested.available
      ? suggested.items.map((i) => ({ ...i, more: false }))
      : (await llm.plan(job.text)).items;
    if (!items.length) {
      await step({ stage: "done", note: "Tell me what groceries you need, like “eggs, milk and bread”." });
      return job;
    }
    await step({ stage: "finding" });
    const stocked = catalog.filter((p) => p.in_stock);
    const have = new Map(cart.map((l) => [l.product_id, l.qty]));
    const ids = await llm.match(items, stocked, [...have.keys()]);

    await step({ stage: "checking" });
    const wanted = new Map<string, number>();
    const missing: string[] = [];
    const already: string[] = [];
    items.forEach((item, n) => {
      const p = ids[n] ? byId.get(ids[n]) : undefined;
      if (!p?.in_stock) missing.push(item.query);
      else if (have.has(p.product_id) && !item.more) already.push(p.name);
      else wanted.set(p.product_id, Math.min(12, (wanted.get(p.product_id) ?? 0) + item.qty));
    });
    const at = Date.now() + (await store.getClockOffset());
    await Promise.all(
      [...wanted].map(([product_id, qty], n) =>
        store.putCartLine(job.user_id, {
          product_id,
          qty: qty + (have.get(product_id) ?? 0),
          unit_price_cents: byId.get(product_id)!.price_cents,
          state: "review",
          added_by: "agent",
          added_at: new Date(at + n).toISOString(),
        }),
      ),
    );
    await step({
      stage: "done",
      added: [...wanted.keys()].map((id) => byId.get(id)!.name),
      missing,
      already: [...new Set(already)],
    });
  } catch (e) {
    console.error("prompt failed", job.prompt_id, e instanceof Error ? e.message : e);
    await step({ stage: "failed", note: "I couldn't do that just now. Try again, or search for the items." });
  }
  return job;
}
