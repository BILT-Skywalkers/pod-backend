import { z } from "zod";
export const PlannedItemSchema = z.object({ query: z.string().min(1).max(80), qty: z.number().int().min(1).max(12) });
export const PlanSchema = z.object({ items: z.array(PlannedItemSchema).max(20) });
export type Plan = z.infer<typeof PlanSchema>;
export interface LlmClient {
  readonly mode: "mock" | "live";
  plan(text: string): Promise<Plan>;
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
        return m ? { query: m[2]!, qty: Math.min(12, Math.max(1, Number(m[1]))) } : { query: s, qty: 1 };
      });
    return PlanSchema.parse({ items: items.slice(0, 20) });
  }
}
