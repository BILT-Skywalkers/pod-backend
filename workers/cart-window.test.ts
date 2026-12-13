import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { outcome } from "../apps/web/src/components/Notices.tsx";
import { createService, type Service } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, type Adapters, type CloseInput } from "../packages/adapters/src/index.ts";
import { joinLeadMs, neighborCarts, nextWindow, type Member, type Share } from "../packages/core/src/index.ts";
import { runLifecycle } from "./lifecycle.ts";

const HASH = "bldg_window_test";
let a: Adapters;
let s: Service;
let minutes: number;
let scheduled: { pod_id: string; at: Date }[];

afterEach(() => void vi.useRealTimers());
beforeEach(async () => {
  a = await createAdapters(loadConfig({ CART_WINDOW_MINUTES: "120" }));
  minutes = 0;
  scheduled = [];
  const real = a.store.getClockOffset.bind(a.store);
  a.store.getClockOffset = async () => (await real()) + minutes * 60_000;
  s = createService(a, {
    schedule: async (p: CloseInput, at: Date) => void scheduled.push({ pod_id: p.pod_id, at }),
    closeNow: async () => {},
  });
});

/** A neighbor whose cart holds one item at this price. */
async function neighbor(user_id: string, cents: number) {
  const base = (await a.store.getMember("demo-12f"))!;
  const m: Member = { ...base, user_id, name: user_id, building_hash: HASH, building_name: "Window Test", demo: false };
  await a.store.putMember(m);
  const products = await a.store.listProducts();
  a.store.listProducts = async () => [
    ...products,
    { ...products[0]!, product_id: `item-${user_id}`, name: `Item ${user_id}`, price_cents: cents },
  ];
  s = createService(a, {
    schedule: async (p, at) => void scheduled.push({ pod_id: p.pod_id, at }),
    closeNow: async () => {},
  });
  await s.addItem(user_id, `item-${user_id}`, 1);
}
const start = (u: string) => s.schedule(u, "next");
const join = async (u: string) => s.makeWhole(u, (await s.matches(u)).best_match!.pod_id);
const close = (pod_id: string) => runLifecycle(a, { building_hash: HASH, pod_id, force: false }, async () => {});

it("waits out its window, takes neighbors past $35, then places one order", async () => {
  for (const [u, cents] of [
    ["n1", 500],
    ["n2", 2400],
    ["n3", 700],
    ["n4", 800],
  ] as const)
    await neighbor(u, cents);
  const orders: unknown[] = [];
  const place = a.checkout.placeOrder.bind(a.checkout);
  a.checkout.placeOrder = async (o) => (orders.push(o), place(o));

  const { pod } = await start("n1");
  expect(pod).toMatchObject({ total_cents: 500, needed_cents: 3000 });
  expect(scheduled).toHaveLength(1);
  minutes = 30;
  expect((await join("n2")).pod).toMatchObject({ pod_id: pod.pod_id, total_cents: 2900, needed_cents: 600 });
  minutes = 60;
  expect((await join("n3")).pod).toMatchObject({
    pod_id: pod.pod_id,
    total_cents: 3600,
    needed_cents: 0,
    status: "OPEN",
  });
  // Past the minimum, but the window is still open: nothing is ordered, and a fourth neighbor still fits.
  expect(await close(pod.pod_id)).toEqual(["lock:skip"]);
  minutes = 90;
  expect((await join("n4")).pod).toMatchObject({ pod_id: pod.pod_id, total_cents: 4400, status: "OPEN" });
  expect(orders).toHaveLength(0);

  minutes = 121;
  expect((await close(pod.pod_id)).at(-1)).toBe("release:done");
  expect(orders).toHaveLength(1);
  for (const u of ["n1", "n2", "n3", "n4"]) {
    const o = await s.order(u, pod.pod_id);
    expect(o).toMatchObject({ pod: { status: "CONFIRMED" }, share: { state: "CHARGED" }, closes_in_s: 0 });
    expect(outcome(o)!.title).toBe("Your groceries are ordered");
  }
});

it("releases everyone when the window ends under $35, and a later neighbor starts a new cart", async () => {
  await neighbor("n1", 500);
  await neighbor("n2", 2400);
  const { pod } = await start("n1");
  minutes = 121;
  await close(pod.pod_id);
  const o = await s.order("n1", pod.pod_id);
  expect(o.share.state).toBe("RELEASED");
  expect(outcome(o)!.body).toMatch(/weren't charged/);
  expect((await s.matches("n2")).best_match).toBeNull();
  expect((await start("n2")).pod.pod_id).not.toBe(pod.pod_id);
});

it("puts two neighbors who start at the same moment in one cart", async () => {
  await neighbor("n1", 500);
  await neighbor("n2", 2400);
  const [x, y] = await Promise.all([start("n1"), start("n2")]);
  expect(x.pod.pod_id).toBe(y.pod.pod_id);
  expect((await a.store.getPod(HASH, x.pod.pod_id))!.total_cents).toBe(2900);
  expect((await s.matches("n1").catch(() => null))?.new_cart.choices ?? []).toEqual([]);
});

it("works out the closing and delivery times from now", () => {
  const w = nextWindow(new Date("2026-12-13T18:05:00-05:00"), 120);
  expect(w.label).toBe("Tonight, 9 to 10 PM");
  expect(w.closes_at).toBe("2026-12-14T01:05:00.000Z");
  expect(nextWindow(new Date("2026-12-13T23:30:00-05:00"), 5).label).toBe("Tomorrow, 12:30 to 1:30 AM");
  expect(nextWindow(new Date("2026-12-13T10:00:00-05:00"), 5).label).toBe("Today, 11 AM to 12 PM");
  const open = (min: number) =>
    joinLeadMs({
      created_at: "2026-12-13T10:00:00Z",
      closes_at: new Date(Date.parse("2026-12-13T10:00:00Z") + min * 60_000).toISOString(),
    });
  expect(open(120)).toBe(15 * 60_000);
  expect(open(4)).toBe(30_000);
});

it("in real time, the sample cart closes soon and keeps its $18.00", () => {
  const at = new Date("2026-12-14T15:00:00-05:00");
  const { pods, shares } = neighborCarts({ hash: "bldg_x", name: "X" }, at, nextWindow(at, 5));
  expect(pods[0]).toMatchObject({
    label: "Today, 4 to 5 PM",
    total_cents: 1800,
    closes_at: "2026-12-14T20:05:00.000Z",
  });
  expect(shares.filter((x: Share) => x.pod_id === pods[0]!.pod_id)).toHaveLength(2);
});

it("never moves a neighbor's cart: another time is another cart", async () => {
  for (const [u, cents] of [
    ["n1", 500],
    ["n2", 2400],
    ["n3", 700],
  ] as const)
    await neighbor(u, cents);
  const { pod } = await s.schedule("n1", "2026-12-14T18:30");
  const before = await a.store.getPod(HASH, pod.pod_id);

  const other = await s.schedule("n2", "2026-12-14T19:00");
  expect(other.pod.pod_id).not.toBe(pod.pod_id);
  expect(await a.store.getPod(HASH, pod.pod_id)).toEqual(before);

  // The same time joins that cart. Only its total changes.
  const same = await s.schedule("n3", "2026-12-14T18:30");
  expect(same.pod.pod_id).toBe(pod.pod_id);
  expect(await a.store.getPod(HASH, pod.pod_id)).toEqual({ ...before, total_cents: 1200 });
});

it("for a demo, closes 10 seconds after reaching $35, but not a cart planned for later", async () => {
  for (const [u, cents] of [
    ["n1", 500],
    ["n2", 3100],
    ["n3", 4000],
  ] as const)
    await neighbor(u, cents);
  a.cfg.CART_CLOSE_AFTER_MINIMUM_SECONDS = 10;
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"], now: Date.now() });
  const closed: CloseInput[] = [];
  s = createService(a, { schedule: async () => {}, closeNow: async (i) => void closed.push(i) });
  const { pod } = await start("n1");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(closed).toHaveLength(0);

  expect(await join("n2")).toMatchObject({ pod: { status: "OPEN", total_cents: 3600 }, closes_in_s: 10 });
  await vi.advanceTimersByTimeAsync(9_000);
  expect(closed).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(3_000);
  expect(closed).toEqual([{ building_hash: HASH, pod_id: pod.pod_id, force: false }]);
  expect((await close(pod.pod_id)).at(-1)).toBe("release:done");
  expect((await s.order("n1", pod.pod_id)).pod.status).toBe("CONFIRMED");

  await s.schedule("n3", "2026-12-14T18:30");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(closed).toHaveLength(1);
});
