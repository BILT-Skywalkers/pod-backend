import { beforeEach, describe, expect, it } from "vitest";
import { createLive, type LiveMessage } from "../netlify/server/live.ts";
import { createService, type Service } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, type Adapters } from "../packages/adapters/src/index.ts";
import { DEMO_USER_ID as ME, PublicPodSchema } from "../packages/core/src/index.ts";
import { runPrompt } from "./prompt.ts";

let a: Adapters;
let s: Service;
let last: Promise<unknown>;
beforeEach(async () => {
  a = await createAdapters(loadConfig({}));
  s = createService(a, null, (j) => void (last = runPrompt(a, j)));
});
async function ask(text: string) {
  const { prompt_id } = await s.prompt(ME, text);
  await last;
  return s.promptStatus(ME, prompt_id);
}

describe("prompt bar", () => {
  it("adds items for review and blocks checkout until they're kept", async () => {
    const p = await ask("we're out of butter and milk, need bread and eggs");
    expect(p).toMatchObject({ stage: "done", already: [expect.stringMatching(/Milk|Eggs/), expect.any(String)] });
    expect(p.added).toHaveLength(2);
    const cart = await s.cart(ME);
    expect(cart.lines.filter((l) => l.state === "review")).toHaveLength(2);
    expect(cart.needs_review).toBe(true);
    await expect(s.makeWhole(ME, "pod_42")).rejects.toMatchObject({ code: "review_needed" });
    expect((await s.keepAll(ME)).needs_review).toBe(false);
  });
  it("never adds what the model made up", async () => {
    a.llm.plan = async () => ({
      items: [
        { query: "unicorn", qty: 1, more: false },
        { query: "butter", qty: 2, more: false },
        { query: "coffee", qty: 1, more: true },
      ],
      brand_items: [],
      not_sold: [],
    });
    a.llm.match = async () => ["not-a-product", "salted-butter", "coffee-beans"];
    expect(await ask("x")).toMatchObject({ added: ["Salted Butter", "Coffee Beans"], missing: ["unicorn"] });
    const { lines } = await s.cart(ME);
    for (const [product_id, qty] of [
      ["salted-butter", 2],
      ["coffee-beans", 2],
    ])
      expect(lines).toContainEqual(expect.objectContaining({ product_id, qty, state: "review" }));
  });
  it("says so when planning fails, and leaves the cart alone", async () => {
    a.llm.plan = async () => {
      throw new Error("down");
    };
    expect((await ask("eggs")).stage).toBe("failed");
    expect((await s.cart(ME)).count).toBe(4);
  });
  it("is capped per hour", async () => {
    for (let i = 0; i < 40; i++) await ask("bread");
    await expect(s.prompt(ME, "bread")).rejects.toMatchObject({ status: 429 });
  });
  it("is private to the member who asked", async () => {
    const { prompt_id } = await s.prompt(ME, "bread");
    await expect(s.promptStatus("demo-n1", prompt_id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("the agents together", () => {
  it("shops groceries and a brand side by side, and asks for a size instead of guessing", async () => {
    const p = await ask("bread and a white slub tee");
    expect(p.agents.map((x) => [x.id, x.state])).toEqual([
      ["planner", "done"],
      ["grocer", "done"],
      ["scout", "done"],
      ["checker", "done"],
    ]);
    expect(p.added).toHaveLength(2);
    expect(p.watch_url).toBeNull();
    const c = await s.cart(ME);
    expect(c.brand_lines).toMatchObject([{ option: null, state: "review", unit_price_cents: 4800 }]);
    expect(c.brand_lines[0]!.options.map((o) => o.label)).toEqual(["S", "M"]); // L is sold out
    const id = c.brand_lines[0]!.product_id;
    expect((await s.keepAll(ME)).brand_lines[0]!.state).toBe("review");
    await expect(s.chooseOption(ME, id, "SAMPLE-2")).rejects.toMatchObject({ code: "unknown_option" });
    expect((await s.chooseOption(ME, id, "SAMPLE-1")).brand_lines).toMatchObject([{ option: "M", state: "active" }]);
  });
  it("still brings the groceries when the brand's site can't be read", async () => {
    a.string.readPages = async () => {
      throw new Error("down");
    };
    const p = await ask("bread and a white slub tee");
    expect(p).toMatchObject({ stage: "done", missing: ["a white slub tee"] });
    expect(p.added).toHaveLength(1);
    expect(p.agents.find((x) => x.id === "scout")!.state).toBe("failed");
  });
});

describe("live socket", () => {
  it("sends totals only, and only when they change", async () => {
    const got: LiveMessage[] = [];
    const live = createLive(s, ME, { send: (t) => got.push(JSON.parse(t)) });
    live.receive("not json");
    live.receive(JSON.stringify({ pods: ["pod_42", "pod_nope"] }));
    await live.tick();
    await live.tick();
    expect(got).toHaveLength(1);
    await s.makeWhole(ME, "pod_42");
    await live.tick();
    expect(got).toHaveLength(2);
    for (const m of got) if (m.type === "pod") PublicPodSchema.parse(m.pod); // strict: an extra field fails
    expect(got[1]).toMatchObject({ pod: { total_cents: 4046 } });
  });
  it("won't show a neighbor's order on its own, even by ID", async () => {
    const solo = await s.checkoutAlone(ME);
    expect(await s.publicPod("demo-n1", solo.pod.pod_id)).toBeNull();
    expect(await s.publicPod(ME, solo.pod.pod_id)).not.toBeNull();
  });
});
