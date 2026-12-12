import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Product } from "../../../core/src/index.ts";
import { PlanSchema, type LlmClient, type Plan } from "./index.ts";

const PLANNER = `You turn a message to a grocery app into a short shopping list.

- List what the person needs to buy, one generic grocery item per entry ("eggs", "sandwich bread"), without brands or sizes unless they asked for one.
- For a meal or an occasion, list the main ingredients for the number of people, leaving out pantry basics such as salt and oil unless asked.
- qty is the number of packages to buy, which is usually 1.
- Set more to true only when they ask for more of something, as in "more coffee" or "another milk".
- If the message isn't about groceries or household goods, return no items.`;

const MATCHER = `You match shopping list items to products in one store.

For each item, in order, give the product_id of the closest product a shopper would accept, or null if the store has nothing suitable. If a product marked "in cart" fits, choose it. Otherwise, when several fit, choose the most ordinary one. Copy product_ids exactly from the product list.`;

const CHOOSER = `You compare grocery listings. For each numbered want, pick the option a shopper would accept as the same thing: the same kind of product, closest in size, ordinary rather than premium or multi-pack. Give its option number, or null if none is the same kind of product. Answer every want, in order.`;
const ChooseSchema = z.object({
  choices: z.array(z.object({ want: z.number().int(), option: z.number().int().nullable() })),
});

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
    return (await this.ask(this.planner, PLANNER, text, PlanSchema)) ?? { items: [] };
  }
  async choose(asks: { want: string; options: string[] }[]) {
    const text = asks
      .map(
        (a, n) => `Want ${n + 1}: ${a.want}\n${a.options.map((o, i) => `  ${i + 1}. ${o}`).join("\n") || "  (none)"}`,
      )
      .join("\n\n");
    const r = await this.ask(this.fast, CHOOSER, text, ChooseSchema);
    return asks.map((a, n) => {
      const pick = r?.choices.find((c) => c.want === n + 1)?.option;
      return pick && a.options[pick - 1] ? pick - 1 : null;
    });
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
