import { searchCatalog, type Product } from "../../../core/src/index.ts";
import { z } from "zod";

export const PlannedItemSchema = z.object({
  query: z.string().min(1).max(80),
  qty: z.number().int().min(1).max(12),
  /** They asked for more of something that may already be in the cart. */
  more: z.boolean(),
});
export const PlanSchema = z.object({ items: z.array(PlannedItemSchema).max(20) });
export type Plan = z.infer<typeof PlanSchema>;
export interface LlmClient {
  readonly mode: "mock" | "live";
  /** Turns what the member typed into a shopping list. */
  plan(text: string): Promise<Plan>;
  /** For each want, the index of the option a shopper would accept as the same thing, or null. */
  choose(asks: { want: string; options: string[] }[]): Promise<(number | null)[]>;
  /** Picks a product for each item, in order. Null when the store has nothing suitable. */
  match(items: Plan["items"], products: readonly Product[], in_cart: string[]): Promise<(string | null)[]>;
}

/** Rule-based stand-in: enough for "we're out of eggs and milk, need bread". */
export class MockLlm implements LlmClient {
  readonly mode = "mock" as const;
  async plan(text: string) {
    const items = text
      .toLowerCase()
      .replace(/\b(we're|we are|i'm|out of|need|some|buy|get|please|for \w+)\b/g, " ")
      .split(/,|\band\b|\n/)
      .map((s) => s.replace(/[^a-z0-9 -]/g, "").trim())
      .filter(Boolean)
      .map((s) => {
        const m = /^(\d{1,2}) (.+)$/.exec(s);
        return m
          ? { query: m[2]!, qty: Math.min(12, Math.max(1, Number(m[1]))), more: false }
          : { query: s, qty: 1, more: false };
      });
    return PlanSchema.parse({ items: items.slice(0, 20) });
  }
  choose = async (asks: { want: string; options: string[] }[]) =>
    asks.map(({ want, options }) => {
      const words = want.split(",")[0]!.toLowerCase().split(" ");
      const i = options.findIndex((o) => words.every((w) => o.toLowerCase().includes(w)));
      return i < 0 ? null : i;
    });
  match = async (items: Plan["items"], products: readonly Product[]) =>
    items.map((i) => searchCatalog(products, i.query, 1)[0]?.product_id ?? null);
}
