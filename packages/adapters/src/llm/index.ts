import { BRANDS, BrandIdSchema, searchCatalog, type Product } from "../../../core/src/index.ts";
import { z } from "zod";

export const PlannedItemSchema = z.object({
  query: z.string().min(1).max(80),
  qty: z.number().int().min(1).max(12),
  /** They asked for more of something that may already be in the cart. */
  more: z.boolean(),
});
/** Something one of the brands sells, rather than the grocery store. */
export const BrandAskSchema = z.object({
  query: z.string().min(1).max(120),
  store: BrandIdSchema,
  /** A size or color they named, if it's one the brand has them choose. */
  option: z.string().max(40).nullable(),
});
export type BrandAsk = z.infer<typeof BrandAskSchema>;
export const PlanSchema = z.object({
  items: z.array(PlannedItemSchema).max(20),
  brand_items: z.array(BrandAskSchema).max(6),
  /** Things nobody here sells. */
  not_sold: z.array(z.string().max(80)).max(10),
});
export type Plan = z.infer<typeof PlanSchema>;
export interface LlmClient {
  readonly mode: "mock" | "live";
  /** Turns what the member typed into a shopping list. */
  plan(text: string): Promise<Plan>;
  /** Indexes of the options that fit, best first. Empty when none do. */
  shortlist(want: string, options: string[], max: number): Promise<number[]>;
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
    const sold = /\b(tee|shirt|jeans|sweater|jacket|wallet|sling|backpack|laptop sleeve)\b/;
    return PlanSchema.parse({
      items: items.filter((i) => !sold.test(i.query)).slice(0, 20),
      brand_items: items
        .filter((i) => sold.test(i.query))
        .map((i) => ({
          query: i.query,
          store: /wallet|sling|backpack|sleeve/.test(i.query) ? BRANDS[1].id : BRANDS[0].id,
          option: null,
        })),
      not_sold: [],
    });
  }
  shortlist = async (want: string, options: string[], max: number) => {
    const words = want
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2);
    return options
      .map((o, i) => ({ i, hits: words.filter((w) => o.toLowerCase().includes(w)).length }))
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, max)
      .map((x) => x.i);
  };
  match = async (items: Plan["items"], products: readonly Product[]) =>
    items.map((i) => searchCatalog(products, i.query, 1)[0]?.product_id ?? null);
}
