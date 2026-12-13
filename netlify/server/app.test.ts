import { createAdapters, loadConfig, type MockWhop } from "../../packages/adapters/src/index.ts";
import { DEMO_USER_ID, demoData } from "../../packages/core/src/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";

let app: ReturnType<typeof createApp>;
let adapters: Awaited<ReturnType<typeof createAdapters>>;
beforeEach(async () => {
  adapters = await createAdapters(loadConfig({}));
  app = createApp(async () => adapters);
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; body: any; text: string }> {
  const r = await app.request(path, { method, ...(body !== undefined && { body: JSON.stringify(body) }) });
  const text = await r.text();
  return { status: r.status, body: JSON.parse(text), text };
}

describe("the demo, end to end", () => {
  it("shop, cart, match, make a whole, savings", async () => {
    const home = (await call("GET", "/api/home")).body;
    expect(home).toMatchObject({
      building: "Riverside Lofts",
      unit: "Apt 12F",
      open_carts: 3,
      saved: { month: "Dec", cents: 3811, carts: 5 },
      cart: { count: 4, subtotal_cents: 2246 },
    });
    expect((await call("GET", "/api/cart")).body.alone).toMatchObject({
      small_order_fee_cents: 300,
      delivery_fee_cents: 499,
      total_cents: 3045,
    });

    const m = (await call("GET", "/api/cart/matches")).body;
    expect(m.best_match).toMatchObject({
      pod_id: "pod_42",
      label: "Tonight, 8 to 9 PM",
      from_neighbors_cents: 1800,
      cart_total_after_cents: 4046,
      you_pay_cents: 2446,
      saved_cents: 599,
    });
    expect(m.open_carts).toHaveLength(1);
    expect(m.open_carts[0]).toMatchObject({
      pod_id: "pod_43",
      total_cents: 6420,
      free_delivery: true,
      saved_cents: 699,
    });
    expect(m.browse.carts).toMatchObject([
      {
        pod_id: "pod_42",
        delivery: { day: "Sat, Dec 12", hours: "8 to 9 PM" },
        needed_cents: 1700,
        you_pay_cents: 2446,
      },
      { pod_id: "pod_43", delivery: { day: "Sun, Dec 13", hours: "10 AM to 12 PM" }, needed_cents: 0 },
      { pod_id: "pod_44", delivery: { day: "Mon, Dec 14", hours: "6 to 7 AM" } },
    ]);
    expect(m.browse.days).toHaveLength(7);
    expect(m.browse.days[0]).toMatchObject({ date: "2026-12-12", times: expect.arrayContaining(["18:30", "21:00"]) });
    expect(m.browse.days[0].times).not.toContain("18:00");
    // 5 PM on the demo clock, open for two hours.
    expect(m.new_cart).toMatchObject({
      choices: [{ id: "next", label: "Tonight, 8 to 9 PM" }],
      open_minutes: 120,
    });

    const done = (await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" })).body;
    expect(done).toMatchObject({
      pod: { total_cents: 4046, needed_cents: 0 },
      share: { state: "HELD", pay_cents: 2446, saved_cents: 599 },
      bilt_points_estimate: 24,
    });
    expect((await call("GET", "/api/cart")).body.count).toBe(0);
    const s = (await call("GET", "/api/savings")).body;
    expect(s).toMatchObject({
      saved_cents: 4410,
      pending_cents: 599,
      carts: 6,
      per_cart_cents: 735,
      small_order_skipped_cents: 1500,
      delivery_skipped_cents: 2495,
      offers_cents: 415,
    });
    expect(s.weeks.map((w: { cents: number }) => w.cents)).toEqual([2397, 2013, 0, 0]);
    expect((await call("GET", "/api/pods/mine")).body.pods).toHaveLength(1);
  });
});

describe("cart", () => {
  it("adds, changes and removes lines, pricing them on the server", async () => {
    expect(
      (await call("POST", "/api/cart/items", { product_id: "bananas", qty: 2, unit_price_cents: 1 })).body.alone
        .subtotal_cents,
    ).toBe(2246 + 398);
    expect((await call("PATCH", "/api/cart/items/bananas", { qty: 1 })).body.alone.subtotal_cents).toBe(2246);
    expect((await call("DELETE", "/api/cart/items/bananas")).body.count).toBe(3);
  });
  it("rejects bad input with one error shape", async () => {
    for (const [body, status] of [
      [{ product_id: "nope" }, 404],
      [{ product_id: "bananas", qty: 1.5 }, 400],
      [{ product_id: "bananas", qty: -1 }, 400],
    ] as const) {
      const r = await call("POST", "/api/cart/items", body);
      expect(r.status).toBe(status);
      expect(Object.keys(r.body.error).sort()).toEqual(["code", "message", "retryable"]);
    }
  });
});

describe("paying", () => {
  it("keeps a declined member out of the total, then lets them retry", async () => {
    const d = (await call("POST", "/api/cart/make-whole", { pod_id: "pod_42", confirmation_token: "decline" })).body;
    expect(d).toMatchObject({ share: { state: "RETRY" }, pod: { total_cents: 1800 } });
    expect(Date.parse(d.share.retry_until)).toBeGreaterThan(0);
    expect((await call("GET", "/api/cart")).body.count).toBe(4);
    expect((await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" })).body).toMatchObject({
      share: { state: "HELD" },
      pod: { total_cents: 4046 },
    });
  });
  it("never places a second hold while the first is undecided, then picks up the result", async () => {
    const whop = adapters.whop as MockWhop;
    const create = vi
      .spyOn(whop, "createHold")
      .mockResolvedValue({ payment_id: "pay_x", status: "requires_action", client_secret: "cs_1", amount_cents: 2446 });
    const status = vi.spyOn(whop, "getStatus").mockResolvedValue("pending");
    const first = (await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" })).body;
    expect(first).toMatchObject({ share: { state: "OPEN" }, action_secret: "cs_1", pod: { total_cents: 1800 } });
    expect((await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" })).body.error.code).toBe("payment_pending");
    expect(create).toHaveBeenCalledTimes(1);
    status.mockResolvedValue("authorized");
    const later = (await call("GET", "/api/orders/pod_42")).body;
    expect(later).toMatchObject({ share: { state: "HELD" }, pod: { total_cents: 4046 } });
    expect(JSON.stringify(later)).not.toContain("cs_1");
    expect((await call("GET", "/api/orders/pod_42")).body.pod.total_cents).toBe(4046);
  });
  it("won't count a hold for the wrong amount", async () => {
    vi.spyOn(adapters.whop, "createHold").mockResolvedValue({
      payment_id: "pay_x",
      status: "authorized",
      client_secret: null,
      amount_cents: 2500,
    });
    expect((await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" })).body.error.code).toBe("amount_mismatch");
    expect((await call("GET", "/api/orders/pod_42")).body).toMatchObject({
      share: { state: "RELEASE_DUE" },
      pod: { total_cents: 1800 },
    });
  });
  it("won't join the same cart twice", async () => {
    await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" });
    await call("POST", "/api/cart/items", { product_id: "bananas" });
    expect((await call("GET", "/api/cart/matches")).body.best_match.pod_id).toBe("pod_43");
    expect((await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" })).body.error.code).toBe("already_joined");
  });
  it("refuses a locked cart, an empty cart and unreviewed agent items", async () => {
    const pod = (await adapters.store.listPods("bldg_demo_riverside")).find((p) => p.pod_id === "pod_42")!;
    await adapters.store.setPodStatus(pod, ["OPEN"], "LOCKED");
    expect((await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" })).body.error.code).toBe("cart_closed");
    const line = (await adapters.store.listCart(DEMO_USER_ID))[0]!;
    await adapters.store.putCartLine(DEMO_USER_ID, { ...line, state: "review" });
    expect((await call("POST", "/api/cart/make-whole", { pod_id: "pod_43" })).body.error.code).toBe("review_needed");
    for (const l of await adapters.store.listCart(DEMO_USER_ID))
      await adapters.store.deleteCartLine(DEMO_USER_ID, l.product_id);
    expect((await call("POST", "/api/cart/checkout-alone", {})).body.error.code).toBe("empty_cart");
  });
  it("checks out alone at full fees, outside the building's carts", async () => {
    const r = (await call("POST", "/api/cart/checkout-alone", {})).body;
    expect(r).toMatchObject({ kind: "alone", share: { state: "HELD", pay_cents: 3045, saved_cents: 0 } });
    expect((await call("GET", "/api/home")).body.open_carts).toBe(3);
  });
  it("starts a cart for the day and time a member picks, or joins the one already there", async () => {
    const pick = (window: string) => call("POST", "/api/cart/schedule", { window });
    expect((await pick("2026-12-13T10:00")).body.pod.pod_id).toBe("pod_43");
    await call("POST", "/api/cart/items", { product_id: "bananas" });
    expect((await pick("2026-12-15T18:30")).body).toMatchObject({
      share: { state: "HELD" },
      pod: { total_cents: 199, window: "Tue, Dec 15, 6:30 to 7:30 PM", closes_at: "2026-12-15T22:30:00.000Z" },
    });
    expect((await call("GET", "/api/home")).body.open_carts).toBe(4);
    for (const bad of [
      "2020-01-01T08:00",
      "2026-12-12T18:00",
      "2026-12-25T10:00",
      "2026-12-15T18:37",
      "2026-12-15",
      "x",
    ])
      expect((await pick(bad)).body.error.code).toBe("bad_window");
  });
});

it("no endpoint exposes a neighbor's items or identity", async () => {
  const secrets = [
    ...demoData().shares.flatMap((s) => [s.user_id, s.share_id, s.payment_id!]),
    ...demoData()
      .members.filter((m) => m.user_id !== DEMO_USER_ID)
      .flatMap((m) => [m.name, m.unit]),
    "Demo item",
    "building_hash",
  ];
  const out = [
    ...(await Promise.all(
      ["/api/health", "/api/home", "/api/cart", "/api/cart/matches", "/api/savings"].map((p) => call("GET", p)),
    )),
    await call("POST", "/api/cart/make-whole", { pod_id: "pod_42" }),
    ...(await Promise.all(
      ["/api/carts", "/api/pods/mine", "/api/orders/pod_42", "/api/orders/pod_43", "/api/savings"].map((p) =>
        call("GET", p),
      ),
    )),
  ];
  for (const r of out) for (const s of secrets) expect(r.text).not.toContain(s);
});

it("keeps the address typed when paying for the order email, without sending it back", async () => {
  const r = await app.request("/api/cart/make-whole", {
    method: "POST",
    body: JSON.stringify({ pod_id: "pod_42", receipt_email: "typed@example.com" }),
  });
  expect(r.status).toBe(200);
  expect(await r.text()).not.toContain("typed@");
  expect((await adapters.store.getShare("pod_42", DEMO_USER_ID))!.receipt_email).toBe("typed@example.com");
});
