import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { BRANDS, type Product } from "../../../core/src/index.ts";
import { PlanSchema, type LlmClient, type Plan } from "./index.ts";

const PLANNER = `You plan a shopping request for an app that sells groceries and opens a few brands' own shops. Split the request into what each can supply.

items: groceries and household goods.
- One generic item per entry ("eggs", "sandwich bread"), without brands or sizes unless they asked for one.
- For a meal or an occasion, list the main ingredients for the number of people, leaving out pantry basics such as salt and oil unless asked.
- qty is the number of packages to buy, which is usually 1.
- Set more to true only when they ask for more of something, as in "more coffee" or "another milk".

brand_items: things they asked for that one of these brands sells.
${BRANDS.map((b) => `- ${b.id}: ${b.sells}. Shoppers choose a ${b.choice.toLowerCase()}.`).join("\n")}
- query describes one product in a few words, keeping any color, material, fit, men's or women's, or price limit they gave.
- option is the ${BRANDS.map((b) => `${b.choice.toLowerCase()} for ${b.id}`).join(" or the ")}, or null if they didn't say. Write letter sizes as S, M, L or XL.
- Only add what they asked for. Never suggest extras.

not_sold: things they asked for that are neither. If the message isn't a shopping request, leave all three empty.`;

const MATCHER = `You match shopping list items to products in one store.

For each item, in order, give the product_id of the closest product a shopper would accept, or null if the store has nothing suitable. If a product marked "in cart" fits, choose it. Otherwise, when several fit, choose the most ordinary one. Copy product_ids exactly from the product list.`;

const CHOOSER = `You help a shopper pick from one shop's products. From the numbered options, give the numbers of those that fit what they want, best first, up to the limit asked for. Respect any color, material, men's or women's, or price limit they gave. Leave out anything a shopper would call the wrong kind of product. If nothing fits, give an empty list.`;
const ShortlistSchema = z.object({ options: z.array(z.number().int()) });

const MatchSchema = z.object({ matches: z.array(z.object({ item: z.string(), product_id: z.string().nullable() })) });

export class LiveLlm implements LlmClient {
  readonly mode = "live" as const;
  private client: Anthropic;
  private planner: string;
  private fast: string;
  constructor(o: { apiKey?: string; planner: string; fast: string }) {
    if (!o.apiKey) throw new Error("LLM_MODE=live needs ANTHROPIC_API_KEY");
    this.client = new Anthropic({ apiKey: o.apiKey, timeout: 20_000, maxRetries: 1 });
    this.planner = o.planner;
    this.fast = o.fast;
  }
  private async ask<T extends z.ZodType>(model: string, system: string, content: string, schema: T) {
    const r = await this.client.messages.parse({
      model,
      max_tokens: 4_000,
      system,
      messages: [{ role: "user", content }],
      output_config: { effort: "low", format: zodOutputFormat(schema) },
    });
    const { input_tokens, output_tokens } = r.usage;
    console.log(JSON.stringify({ llm: model, input_tokens, output_tokens, stop: r.stop_reason }));
    if (r.stop_reason === "refusal") return null;
    if (!r.parsed_output) throw new Error(`${model} gave no usable answer (${r.stop_reason})`);
    return r.parsed_output as z.infer<T>;
  }
  async plan(text: string): Promise<Plan> {
    return (await this.ask(this.planner, PLANNER, text, PlanSchema)) ?? { items: [], brand_items: [], not_sold: [] };
  }
  async shortlist(want: string, options: string[], max: number) {
    if (!options.length) return [];
    const list = options.map((o, i) => `${i + 1}. ${o}`).join("\n");
    const r = await this.ask(
      this.fast,
      CHOOSER,
      `Options:\n${list}\n\nLimit: ${max}\nThey want: ${want}`,
      ShortlistSchema,
    );
    return [...new Set(r?.options ?? [])]
      .map((n) => n - 1)
      .filter((i) => options[i] !== undefined)
      .slice(0, max);
  }
  async match(items: Plan["items"], products: readonly Product[], in_cart: string[]) {
    const list = products
      .map((p) => `${p.product_id} | ${p.name}, ${p.size}${in_cart.includes(p.product_id) ? " | in cart" : ""}`)
      .join("\n");
    const wanted = items.map((i, n) => `${n + 1}. ${i.query}`).join("\n");
    const r = await this.ask(this.fast, MATCHER, `Products:\n${list}\n\nShopping list:\n${wanted}`, MatchSchema);
    const known = new Set(products.map((p) => p.product_id));
    return items.map((_, n) => {
      const id = r?.matches[n]?.product_id ?? null;
      return id && known.has(id) ? id : null;
    });
  }
}
