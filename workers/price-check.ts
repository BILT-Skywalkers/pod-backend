import { SiteRefused, type Adapters } from "../packages/adapters/src/index.ts";
import type { PriceCheck } from "../packages/core/src/index.ts";

/** Prices the member's cart at a real local store, so "alone" isn't only our own number. Reads pages, buys nothing. */
export async function runPriceCheck(a: Adapters, job: PriceCheck): Promise<PriceCheck> {
  const save = async (change: Partial<PriceCheck>) => void (await a.store.putPriceCheck(Object.assign(job, change)));
  try {
    await save({ stage: "opening" });
    const visit = await a.string.visitStore(
      { zip: job.zip, searches: job.items.map((i) => i.name) },
      (watch_url) => save({ watch_url }),
      (n) => save({ stage: "searching", looking_for: job.items[n]?.name ?? null }),
    );
    await save({ stage: "matching", watch_url: null, looking_for: null });
    // A price per pound can't be compared with ours without weighing it.
    const options = visit.results.map((r) => r.listings.filter((l) => !l.per_lb));
    const picks = await a.llm.choose(
      job.items.map((i, n) => ({ want: `${i.name}, ${i.size}`, options: options[n]!.map((l) => l.name) })),
    );
    const items = job.items.map((i, n) => {
      const hit = options[n]![picks[n] ?? -1];
      return {
        ...i,
        found: hit ? { name: hit.name, price_cents: hit.price_cents, url: visit.results[n]!.url } : null,
      };
    });
    const complete = items.every((i) => i.found);
    const items_cents = items.reduce((sum, i) => sum + i.qty * (i.found?.price_cents ?? 0), 0);
    const fetched_at = new Date().toISOString();
    await a.files.putJson(`prices/${job.check_id}.json`, { zip: job.zip, fetched_at, visit });
    await save({
      stage: "done",
      items,
      store_name: visit.store_name,
      source_url: visit.store_url,
      replay_url: visit.replay_url,
      fetched_at,
      demo: visit.demo,
      items_cents,
      delivery_cents: visit.delivery_cents,
      minimum_cents: visit.minimum_cents,
      // A total that leaves something out would look like a bargain, so there isn't one unless everything was found.
      total_cents: complete && visit.delivery_cents !== null ? items_cents + visit.delivery_cents : null,
    });
  } catch (e) {
    console.error(e instanceof SiteRefused ? "site refused, needs approval" : "price check failed", job.check_id, e);
    await save({
      stage: "failed",
      watch_url: null,
      note:
        e instanceof SiteRefused
          ? "That store isn't letting us look right now."
          : "We couldn't finish checking. Try again in a minute.",
    });
  }
  return job;
}
