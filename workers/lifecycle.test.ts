import { beforeEach, describe, expect, it } from "vitest";
import { createService, type Service } from "../netlify/server/service.ts";
import {
  MockWhop,
  createAdapters,
  loadConfig,
  type Adapters,
  type MemoryFiles,
} from "../packages/adapters/src/index.ts";
import { DEMO_BUILDING, DEMO_USER_ID } from "../packages/core/src/index.ts";
import { createLifecycle, runLifecycle } from "./lifecycle.ts";

const ME = DEMO_USER_ID;
const b = DEMO_BUILDING.hash;
let a: Adapters;
let s: Service;
let minutes: number;
const sleep = async () => void minutes++;
const close = (pod_id: string, extra = {}) =>
  runLifecycle(a, { building_hash: b, pod_id, force: true, ...extra }, sleep);
const pod = async (id: string) => (await a.store.getPod(b, id))!;
const state = async (id: string) => (await a.store.getShare(id, ME))!.state;
const whop = () => a.whop as MockWhop;

beforeEach(async () => {
  a = await createAdapters(loadConfig({}));
  s = createService(a, null);
  minutes = 0;
  // Each wait in a run moves the demo clock on by a minute.
  const real = a.store.getClockOffset.bind(a.store);
  a.store.getClockOffset = async () => (await real()) + minutes * 60_000;
});

describe("closing a cart", () => {
  it("charges everyone once, places one order and confirms it", async () => {
    await s.makeWhole(ME, "pod_42");
    const orders: { lines: { product_id: string; qty: number }[] }[] = [];
    const place = a.checkout.placeOrder.bind(a.checkout);
    a.checkout.placeOrder = async (o) => (orders.push(o), place(o));
    expect(await close("pod_42")).toEqual([
      "lock:charge",
      "charge:order",
      "order:confirm",
      "confirm:release",
      "release:done",
    ]);
    expect(await pod("pod_42")).toMatchObject({ status: "CONFIRMED", total_cents: 4046 });
    expect((await a.store.listShares("pod_42")).map((x) => x.state)).toEqual(["CHARGED", "CHARGED", "CHARGED"]);
    expect(orders).toHaveLength(1);
    expect(orders[0]!.lines).toContainEqual({ product_id: "bananas", qty: 1 });
    const o = await s.order(ME, "pod_42");
    expect(o.share).toMatchObject({ state: "CHARGED", bag_no: 3 });
    expect(await s.savings(ME)).toMatchObject({ saved_cents: 4410, pending_cents: 0, building: { carts: 24 } });
    const [packing] = [...(a.files as MemoryFiles).files.values()] as { bags: { bag: number; unit: string }[] }[];
    expect(packing!.bags.map((x) => x.bag)).toEqual([1, 2, 3]);
    expect(packing!.bags[2]!.unit).toBe("Apt 12F");
  });
  it("does nothing before the deadline, or a second time", async () => {
    const input = { building_hash: b, pod_id: "pod_42" };
    expect(await runLifecycle(a, input, sleep)).toEqual(["lock:skip"]);
    expect((await pod("pod_42")).status).toBe("OPEN");
    await s.makeWhole(ME, "pod_42");
    minutes = 121;
    const runs = await Promise.all([
      runLifecycle(a, input, sleep),
      runLifecycle(a, input, sleep).catch(() => ["lost"]),
    ]);
    expect(runs.filter((r) => r.at(-1) === "release:done")).toHaveLength(1);
    expect(await close("pod_42")).toEqual(["lock:skip"]);
  });
  it("releases everyone when the cart never fills", async () => {
    await s.setItem(ME, "coffee-beans", 0);
    await s.setItem(ME, "large-eggs", 0);
    await s.makeWhole(ME, "pod_42"); // 7.48 + 18.00 is under the $35.00 minimum
    expect((await s.savings(ME)).pending_cents).toBeGreaterThan(0);
    expect((await close("pod_42"))[0]).toBe("lock:unwind");
    expect(await pod("pod_42")).toMatchObject({ status: "CANCELED", total_cents: 0 });
    expect(await state("pod_42")).toBe("RELEASED");
    const mine = (await a.store.getShare("pod_42", ME))!;
    expect(await whop().getStatus(mine.payment_id!)).toBe("voided");
    expect(await s.savings(ME)).toMatchObject({ saved_cents: 3811, pending_cents: 0 });
    expect((await s.cart(ME)).lines.map((l) => l.product_id).sort()).toEqual(["bananas", "oat-milk"]);
  });
  it("refunds everyone when Bilt refuses the order twice", async () => {
    await s.makeWhole(ME, "pod_42");
    expect(await close("pod_42", { drill: "order_fails" })).toContain("order:unwind");
    expect((await a.store.getOrder("pod_42"))!.attempt).toBe(2);
    expect(await pod("pod_42")).toMatchObject({ status: "CANCELED" });
    expect((await s.order(ME, "pod_42")).share).toMatchObject({ state: "REFUNDED", refunded_cents: 2446 });
    expect((await s.savings(ME)).saved_cents).toBe(3811);
    expect((await s.cart(ME)).count).toBe(4);
  });
  it("orders on the second try without charging again", async () => {
    await s.makeWhole(ME, "pod_42");
    let tries = 0;
    a.checkout.placeOrder = async () => ({ session_id: `x${++tries}`, status: tries === 1 ? "failed" : "confirmed" });
    expect((await close("pod_42")).at(-1)).toBe("release:done");
    expect(tries).toBe(2);
    expect((await pod("pod_42")).status).toBe("CONFIRMED");
  });
  it("never refunds when it doesn't know whether the order went through", async () => {
    await s.makeWhole(ME, "pod_42");
    a.checkout.placeOrder = async () => {
      throw new Error("timeout");
    };
    await expect(close("pod_42")).rejects.toThrow("timeout");
    expect(await state("pod_42")).toBe("CHARGED");
    expect((await pod("pod_42")).status).toBe("CHARGED");
  });
});

describe("declined cards at the deadline", () => {
  it("waits out the 15 minutes, drops the share and orders without it", async () => {
    await s.makeWhole(ME, "pod_43", { token: "decline" });
    const path = await close("pod_43");
    expect(path.filter((x) => x === "lock:wait").length).toBeGreaterThanOrEqual(14);
    expect(path.filter((x) => x === "lock:wait").length).toBeLessThanOrEqual(16);
    expect(path).toContain("confirm:release");
    expect(["DROPPED", "RELEASED"]).toContain(await state("pod_43"));
    expect((await pod("pod_43")).total_cents).toBe(6420);
    expect((await s.cart(ME)).count).toBe(4);
  });
  it("lets the member back in with another card while it waits, but nobody new", async () => {
    await s.makeWhole(ME, "pod_43", { token: "decline" });
    let paid = false;
    await runLifecycle(a, { building_hash: b, pod_id: "pod_43", force: true }, async () => {
      minutes++;
      if (minutes !== 3) return;
      paid = (await s.makeWhole(ME, "pod_43", { token: "ok" })).share.state === "HELD";
    });
    expect(paid).toBe(true);
    expect(await state("pod_43")).toBe("CHARGED");
    expect(await pod("pod_43")).toMatchObject({ status: "CONFIRMED", total_cents: 6420 + 2246 });
    await expect(s.makeWhole("demo-n1", "pod_43")).rejects.toThrow();
  });
  it("drops a share whose hold died before the charge, and re-checks the minimum", async () => {
    const r = await s.makeWhole(ME, "pod_42");
    const mine = (await a.store.getShare("pod_42", ME))!;
    expect(r.share.state).toBe("HELD");
    await whop().void(mine.payment_id!, "expired");
    expect(await close("pod_42")).toContain("charge:unwind");
    expect(await state("pod_42")).toBe("DROPPED");
    // The neighbors had been charged by then, or were still held: either way they get it all back.
    const rest = (await a.store.listShares("pod_42")).filter((x) => x.user_id !== ME);
    expect(rest.every((x) => x.state === "REFUNDED" || x.state === "RELEASED")).toBe(true);
  });
});

describe("holds that arrive too late", () => {
  it("voids them without touching the order", async () => {
    await s.makeWhole(ME, "pod_43", { token: "decline" });
    const late = (await a.store.getShare("pod_43", ME))!;
    const hold = await a.whop.createHold({ share_id: "late", pod_id: "pod_43", amount_cents: 1, idempotency_key: "k" });
    await a.store.setShareState(late, ["RETRY"], "RELEASE_DUE", { payment_id: hold.payment_id });
    expect((await close("pod_43")).at(-1)).toBe("release:done");
    expect(await a.whop.getStatus(hold.payment_id)).toBe("voided");
    expect(await state("pod_43")).toBe("RELEASED");
    expect((await pod("pod_43")).status).toBe("CONFIRMED");
  });
});

it("repeating any step is harmless", async () => {
  await s.makeWhole(ME, "pod_42");
  const steps = createLifecycle(a);
  const i = { building_hash: b, pod_id: "pod_42", force: true, run_id: "r1", started_at: new Date().toISOString() };
  for (const step of ["lock", "charge", "order", "confirm", "release"] as const) {
    const first = await steps[step](i);
    expect(await steps[step]({ ...i })).toBe(first);
  }
  expect(await steps.unwind(i).catch(() => "refused")).toBe("refused");
  expect((await pod("pod_42")).status).toBe("CONFIRMED");
});
