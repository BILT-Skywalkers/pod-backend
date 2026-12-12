import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEMO_USER_ID,
  DEMO_BUILDING,
  STORE,
  SEED_CATALOG,
  assertCents,
  centsToDecimal,
  decimalToCents,
  demoData,
  formatUsd,
  matchPods,
  pointsEstimate,
  quoteAlone,
  quoteShare,
  scorePod,
  searchCatalog,
  serializeOwnShare,
  serializePod,
  subtotalCents,
  type MatchInput,
  type Pod,
} from "../src/index.ts";

const demo = demoData();
const [tonight, sunday] = demo.pods as [Pod, Pod];
const input = (o: Partial<MatchInput> = {}): MatchInput => ({
  now: new Date(demo.now),
  building_hash: DEMO_BUILDING.hash,
  store: STORE,
  cart_cents: 2246,
  accepted_slots: ["morning", "midday", "evening", "weekend"],
  preferred_slot: null,
  ...o,
});
const inHours = (h: number) => new Date(Date.parse(demo.now) + h * 3_600_000).toISOString();
const pod = (o: Partial<Pod>): Pod => ({ ...tonight, ...o });

describe("money", () => {
  it("formats and round-trips cents without floats", () => {
    expect(formatUsd(128400)).toBe("$1,284.00");
    for (const c of [0, 5, 99, 100, 2446, 1999999]) expect(decimalToCents(centsToDecimal(c))).toBe(c);
    expect(() => assertCents(24.46)).toThrow();
    expect(() => decimalToCents("1.234")).toThrow();
  });
});

describe("the design's numbers", () => {
  const subtotal = subtotalCents(demo.cart);
  it("$30.45 alone", () => {
    expect(quoteAlone(subtotal)).toMatchObject({
      subtotal_cents: 2246,
      small_order_fee_cents: 300,
      delivery_fee_cents: 499,
      total_cents: 3045,
    });
  });
  it("Tonight: $18.00 from neighbors, $40.46 after, pay $24.46, save $5.99, 24 points", () => {
    expect(tonight.total_cents).toBe(1800);
    const q = quoteShare(subtotal, tonight);
    expect(q).toMatchObject({ cart_total_after_cents: 4046, pay_cents: 2446, saved_cents: 599, free_delivery: false });
    expect(pointsEstimate(q.pay_cents)).toBe(24);
  });
  it("Sunday restock: $64.20, free delivery with you, save $6.99", () => {
    expect(sunday.total_cents).toBe(6420);
    expect(quoteShare(subtotal, sunday)).toMatchObject({ free_delivery: true, saved_cents: 699 });
  });
  it("December: $44.10 over 6 carts once Tonight is pending, and the parts reconcile", () => {
    const sum = (k: "saved_cents" | "small_order_skipped_cents" | "delivery_skipped_cents" | "offers_cents") =>
      demo.ledger.reduce((a, e) => a + e[k], 0);
    expect([sum("saved_cents") + 599, demo.ledger.length + 1]).toEqual([4410, 6]);
    expect([sum("small_order_skipped_cents") + 300, sum("delivery_skipped_cents") + 299, sum("offers_cents")]).toEqual([
      1500, 2495, 415,
    ]);
  });
  it("pod totals equal the sum of their shares", () => {
    for (const p of demo.pods)
      expect(demo.shares.filter((s) => s.pod_id === p.pod_id).reduce((a, s) => a + s.subtotal_cents, 0)).toBe(
        p.total_cents,
      );
  });
});

describe("matcher", () => {
  it("picks Tonight, offers Sunday, and hides the cart outside the member's windows", () => {
    const m = matchPods(demo.pods, input({ preferred_slot: "evening" }));
    expect(m.best?.pod.pod_id).toBe("pod_42");
    expect(m.alternatives.map((a) => a.pod.pod_id)).toEqual(["pod_43"]);
  });
  it("prefers the pod the cart completes", () => {
    const m = matchPods(
      [
        pod({ pod_id: "far", total_cents: 1000, closes_at: inHours(1) }),
        pod({ pod_id: "done", total_cents: 1300, closes_at: inHours(5) }),
      ],
      input(),
    );
    expect(m.best?.pod.pod_id).toBe("done");
  });
  it("prefers the pod brought closest to its minimum", () => {
    expect(
      matchPods(
        [pod({ pod_id: "a", total_cents: 100 }), pod({ pod_id: "b", total_cents: 900 })],
        input({ cart_cents: 500 }),
      ).best?.pod.pod_id,
    ).toBe("b");
  });
  it("applies the time penalty and the window bonus", () => {
    const soon = scorePod(pod({ closes_at: inHours(1) }), input());
    expect(soon.score - scorePod(pod({ closes_at: inHours(11) }), input()).score).toBeCloseTo(1);
    expect(
      scorePod(pod({ closes_at: inHours(1) }), input({ preferred_slot: "evening" })).score - soon.score,
    ).toBeCloseTo(0.5);
  });
  it("breaks ties toward the older pod", () => {
    expect(
      matchPods(
        [pod({ pod_id: "new", created_at: inHours(-1) }), pod({ pod_id: "old", created_at: inHours(-2) })],
        input(),
      ).best?.pod.pod_id,
    ).toBe("old");
  });
  it("needs 15 minutes of lead time", () => {
    expect(matchPods([pod({ closes_at: inHours(14 / 60) })], input()).best).toBeNull();
    expect(matchPods([pod({ closes_at: inHours(0.25) })], input()).best).not.toBeNull();
  });
  it("ignores other buildings, other stores, locked pods and checkout-alone pods", () => {
    expect(
      matchPods(
        [pod({ building_hash: "x" }), pod({ store: "x" }), pod({ status: "LOCKED" }), pod({ kind: "alone" })],
        input(),
      ).best,
    ).toBeNull();
  });
  it("still matches a scheduled pod days out when it is the only fit", () => {
    expect(matchPods([pod({ pod_id: "sched", closes_at: inHours(72) })], input()).best?.pod.pod_id).toBe("sched");
  });
});

describe("privacy", () => {
  it("public pods carry totals only", () => {
    const out = serializePod(tonight);
    expect(Object.keys(out).sort()).toEqual([
      "closes_at",
      "label",
      "minimum_cents",
      "needed_cents",
      "pod_id",
      "status",
      "total_cents",
      "window",
    ]);
    const json = JSON.stringify(demo.pods.map(serializePod));
    for (const s of demo.shares)
      for (const secret of [s.user_id, s.share_id, ...s.lines.map((l) => l.name)]) expect(json).not.toContain(secret);
  });
  it("refuses to serialize someone else's share", () => {
    expect(() => serializeOwnShare(demo.shares[0]!, DEMO_USER_ID)).toThrow();
  });
});

describe("catalog", () => {
  it("has about 150 unique products", () => {
    expect(SEED_CATALOG.length).toBeGreaterThanOrEqual(150);
    expect(new Set(SEED_CATALOG.map((p) => p.product_id)).size).toBe(SEED_CATALOG.length);
  });
  it("finds eggs, milk and bread", () => {
    for (const q of ["eggs", "milk", "bread"]) expect(searchCatalog(SEED_CATALOG, q).length).toBeGreaterThan(1);
    expect(searchCatalog(SEED_CATALOG, "oat milk")[0]?.product_id).toBe("oat-milk");
  });
});

it("every product has a photo, so no tile is ever blank", () => {
  const files = new Set(readdirSync(new URL("../../../apps/web/public/products", import.meta.url)));
  expect(SEED_CATALOG.filter((p) => !files.has(`${p.product_id}.webp`)).map((p) => p.product_id)).toEqual([]);
});
