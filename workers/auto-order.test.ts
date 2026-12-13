import { beforeEach, expect, it, vi } from "vitest";
import { createService, type Service } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, type Adapters } from "../packages/adapters/src/index.ts";
import { DEMO_USER_ID, type CartLine, type PromptJob } from "../packages/core/src/index.ts";

const ME = DEMO_USER_ID;
const CARD = { label: "Visa •••• 4242", member_id: "m", payment_method_id: "pm" };
let a: Adapters;
let s: Service;
/** What the agents leave in the cart. The real ones run in prompt.test.ts. */
let finds: [string, number][];

beforeEach(async () => {
  a = await createAdapters(loadConfig({}));
  for (const l of await a.store.listCart(ME)) await a.store.deleteCartLine(ME, l.product_id);
  await a.store.putMember({ ...(await a.store.getMember(ME))!, saved_card: CARD });
  finds = [["coffee-beans", 2]];
  s = createService(a, { schedule: async () => {}, closeNow: async () => {} }, async (j: PromptJob) => {
    const prices = new Map((await a.store.listProducts()).map((p) => [p.product_id, p.price_cents]));
    for (const [product_id, qty] of finds)
      await a.store.putCartLine(ME, {
        product_id,
        qty,
        unit_price_cents: prices.get(product_id)!,
        state: "review",
        added_by: "agent",
        added_at: new Date().toISOString(),
      } satisfies CartLine);
    await a.store.putPrompt({ ...j, stage: "done", added: finds.map(([id]) => id) });
  });
});
const ask = async (auto = true) => {
  const { prompt_id } = await s.prompt(ME, "coffee", auto);
  return vi.waitFor(
    async () => {
      const p = await s.promptStatus(ME, prompt_id);
      expect(p.stage).toBe("done");
      return p;
    },
    { timeout: 5_000, interval: 20 },
  );
};

it("joins the best cart and holds the saved card without another tap", async () => {
  const hold = vi.spyOn(a.whop, "createHold");
  const capture = vi.spyOn(a.whop, "capture");
  const p = await ask();
  expect(p.orders).toMatchObject([{ pod_id: "pod_42", pay_cents: 2198 }]);
  expect(p.agents.at(-1)).toMatchObject({ id: "buyer", state: "done" });
  expect(hold).toHaveBeenCalledTimes(1);
  expect(hold.mock.calls[0]![0].saved).toEqual({ member_id: "m", payment_method_id: "pm" });
  expect(capture).not.toHaveBeenCalled(); // only the lifecycle charges
  expect((await s.order(ME, "pod_42")).share.state).toBe("HELD");
  expect((await s.cart(ME)).count).toBe(0);
  expect(JSON.stringify(p)).not.toContain("payment_method");
});

it("adds to the cart the member is already in, instead of ordering again", async () => {
  await ask();
  const before = (await a.store.listLedger(ME)).length;
  finds = [["oat-milk", 1]];
  const p = await ask();
  expect(await a.store.listLedger(ME)).toHaveLength(before); // one cart, one saving
  expect(p.orders).toMatchObject([{ pod_id: "pod_42" }]);
  const { share } = await s.order(ME, "pod_42");
  expect(share.state).toBe("HELD");
  expect(share.lines.map((l) => l.product_id).sort()).toEqual(["coffee-beans", "oat-milk"]);
});

it("orders alone when there's no neighbor's cart and it can't fill one by itself", async () => {
  a.store.listPods = async () => [];
  expect((await ask()).orders).toMatchObject([{ title: "Groceries, on their own" }]);
});

it("stops at the spending limit and leaves the items in the cart", async () => {
  finds = [["coffee-beans", 16]];
  const hold = vi.spyOn(a.whop, "createHold");
  const p = await ask();
  expect(p.orders).toEqual([]);
  expect(p.note).toContain("limit");
  expect(hold).not.toHaveBeenCalled();
  expect((await s.cart(ME)).count).toBe(16);
});

it("only waits for review without a saved card, or when not asked to order", async () => {
  const hold = vi.spyOn(a.whop, "createHold");
  expect((await ask(false)).orders).toEqual([]);
  const { saved_card: _, ...m } = (await a.store.getMember(ME))!;
  await a.store.putMember(m);
  expect((await ask(true)).orders).toEqual([]);
  await expect(s.checkoutAlone(ME, { method: "saved" })).rejects.toMatchObject({ code: "review_needed" });
  await s.keepAll(ME);
  await expect(s.checkoutAlone(ME, { method: "saved" })).rejects.toMatchObject({ code: "no_card" });
  expect(hold).not.toHaveBeenCalled();
});

it("keeps a card only when the member agrees", async () => {
  const { saved_card: _, ...m } = (await a.store.getMember(ME))!;
  await a.store.putMember(m);
  await s.addItem(ME, "oat-milk", 1);
  await s.checkoutAlone(ME, { token: "t" });
  expect((await s.home(ME)).auto).toBeNull();
  await s.addItem(ME, "oat-milk", 1);
  await s.checkoutAlone(ME, { token: "t", save_card: true });
  expect((await s.home(ME)).auto).toMatchObject({ card: "Visa •••• 4242" });
});
