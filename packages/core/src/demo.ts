import { SEED_CATALOG } from "./catalog.ts";
import { DEFAULT_FEES, quoteAlone, subtotalCents } from "./fees.ts";
import type { DeliveryWindow } from "./windows.ts";
import type { BuildingStats, CartLine, LedgerEntry, Member, Pod, Share, Slot } from "./types.ts";

/** Demo data behind docs/screens.png. All neighbor data here is fictional and flagged demo: true. */
export const DEMO_NOW = "2026-12-12T17:00:00-05:00";
export const DEMO_USER_ID = "demo-12f";
export const DEMO_BUILDING = { hash: "bldg_demo_riverside", name: "Riverside Lofts" };
export const STORE = "gopuff";

const ALL_SLOTS: Slot[] = ["morning", "midday", "evening", "weekend"];
const member = (user_id: string, name: string, unit: string, card: Member["card"]): Member => ({
  user_id,
  name,
  unit,
  card,
  building_hash: DEMO_BUILDING.hash,
  building_name: DEMO_BUILDING.name,
  dropoff: "Package room, lobby",
  accepted_slots: ALL_SLOTS,
  preferred_slot: "evening",
  demo: true,
});
const price = (id: string) => {
  const p = SEED_CATALOG.find((x) => x.product_id === id);
  if (!p) throw new Error(`seed product missing: ${id}`);
  return p;
};
export interface BuildingRef {
  hash: string;
  name: string;
}
const pod = (
  b: BuildingRef,
  p: Pick<
    Pod,
    | "pod_id"
    | "label"
    | "window_label"
    | "slot"
    | "window_start"
    | "window_end"
    | "closes_at"
    | "created_at"
    | "free_delivery_at_cents"
  >,
): Pod => ({
  ...p,
  // Pod IDs are unique across buildings.
  pod_id: b.hash === DEMO_BUILDING.hash ? p.pod_id : `${p.pod_id}_${b.hash.slice(-8)}`,
  building_hash: b.hash,
  building_name: b.name,
  store: STORE,
  total_cents: 0,
  minimum_cents: DEFAULT_FEES.small_order_minimum_cents,
  status: "OPEN",
  kind: "shared",
  demo: true,
});
function neighborShare(p: Pod, user_id: string, items: [string, number][], joined_at: string): Share {
  const lines = items.map(([id, qty]) => ({
    product_id: id,
    name: price(id).name,
    qty,
    unit_price_cents: price(id).price_cents,
  }));
  const subtotal = subtotalCents(lines);
  const fee = DEFAULT_FEES.share_fee_cents;
  return {
    share_id: `shr_${p.pod_id}_${user_id}`,
    pod_id: p.pod_id,
    building_hash: p.building_hash,
    user_id,
    lines,
    subtotal_cents: subtotal,
    fee_cents: fee,
    pay_cents: subtotal + fee,
    saved_cents: quoteAlone(subtotal).fees_cents - fee,
    state: "HELD",
    payment_id: `mock_pay_${p.pod_id}_${user_id}`,
    retry_until: null,
    refunded_cents: 0,
    joined_at,
    demo: true,
  };
}
const led = (
  at: string,
  pod_id: string,
  label: string,
  small: number,
  delivery: number,
  offers: number,
): LedgerEntry => ({
  user_id: DEMO_USER_ID,
  at,
  pod_id,
  label,
  small_order_skipped_cents: small,
  delivery_skipped_cents: delivery,
  offers_cents: offers,
  saved_cents: small + delivery + offers,
  status: "saved",
  demo: true,
});

const nyDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/New_York" });
/** Moves a sample cart to the next day (or week) it can still be joined, so a later visitor has carts too. */
function moveUp(p: Pod, at: Date, days: number) {
  let by = 0;
  while (Date.parse(p.closes_at) + by * 86_400_000 - at.getTime() < 30 * 60_000) by += days;
  if (!by) return;
  const move = (iso: string) => new Date(Date.parse(iso) + by * 86_400_000).toISOString();
  p.window_start = move(p.window_start);
  p.window_end = move(p.window_end);
  p.closes_at = move(p.closes_at);
  if (p.slot === "evening" && nyDay(new Date(p.closes_at)) !== nyDay(at))
    p.label = p.window_label = p.label.replace("Tonight", "Tomorrow");
}

/** Sample neighbors' open carts, for the demo building or another one. `next` makes the first one close soon. */
export function neighborCarts(b: BuildingRef = DEMO_BUILDING, at = new Date(DEMO_NOW), next?: DeliveryWindow) {
  const tonight = pod(b, {
    pod_id: "pod_42",
    label: "Tonight, 8 to 9 PM",
    window_label: "Tonight, 8 to 9 PM",
    slot: "evening",
    window_start: "2026-12-12T20:00:00-05:00",
    window_end: "2026-12-12T21:00:00-05:00",
    closes_at: "2026-12-12T19:00:00-05:00",
    created_at: "2026-12-12T11:00:00-05:00",
    free_delivery_at_cents: 7500,
  });
  const sunday = pod(b, {
    pod_id: "pod_43",
    label: "Sunday restock",
    window_label: "Sun 10 AM to 12 PM",
    slot: "weekend",
    window_start: "2026-12-13T10:00:00-05:00",
    window_end: "2026-12-13T12:00:00-05:00",
    closes_at: "2026-12-13T09:00:00-05:00",
    created_at: "2026-12-11T18:00:00-05:00",
    free_delivery_at_cents: 7500,
  });
  // Open in the building, but outside the demo member's accepted windows, so it counts without being offered.
  const early = pod(b, {
    pod_id: "pod_44",
    label: "Monday early bird",
    window_label: "Mon 6 to 7 AM",
    slot: "early_morning",
    window_start: "2026-12-14T06:00:00-05:00",
    window_end: "2026-12-14T07:00:00-05:00",
    closes_at: "2026-12-13T21:00:00-05:00",
    created_at: "2026-12-12T09:00:00-05:00",
    free_delivery_at_cents: 7500,
  });

  const shares: Share[] = [
    neighborShare(
      tonight,
      "demo-n1",
      [
        ["paper-towels", 1],
        ["sour-cream", 1],
      ],
      "2026-12-12T11:05:00-05:00",
    ), // 14.98
    neighborShare(tonight, "demo-n2", [["marinara-sauce", 1]], "2026-12-12T13:20:00-05:00"), // placeholder, priced below
    neighborShare(
      sunday,
      "demo-n3",
      [
        ["laundry-detergent", 1],
        ["toilet-paper", 1],
        ["jasmine-rice", 1],
      ],
      "2026-12-11T18:10:00-05:00",
    ), // 35.97
    neighborShare(
      sunday,
      "demo-n4",
      [
        ["olive-oil", 1],
        ["trash-bags", 1],
      ],
      "2026-12-11T20:40:00-05:00",
    ), // 20.98
    neighborShare(
      early,
      "demo-n5",
      [
        ["plain-bagels", 1],
        ["cream-cheese", 1],
      ],
      "2026-12-12T09:10:00-05:00",
    ),
  ];
  // Seeded neighbor lines are trued up with one demo line so pod totals equal the design's $18.00 and $64.20.
  const trueUp = (i: number, target: number) => {
    const s = shares[i]!;
    const others = shares.filter((x, j) => j !== i && x.pod_id === s.pod_id).reduce((a, x) => a + x.subtotal_cents, 0);
    const gap = target - others - (i === 1 ? 0 : s.subtotal_cents);
    const line = { product_id: "demo-item", name: "Demo item", qty: 1, unit_price_cents: gap };
    s.lines = i === 1 ? [line] : [...s.lines, line];
    s.subtotal_cents = subtotalCents(s.lines);
    s.pay_cents = s.subtotal_cents + s.fee_cents;
    s.saved_cents = quoteAlone(s.subtotal_cents).fees_cents - s.fee_cents;
  };
  trueUp(1, 1800);
  trueUp(3, 6420);
  const pods = [tonight, sunday, early];
  if (next) {
    const { label, slot, window_start, window_end, closes_at } = next;
    Object.assign(tonight, { label, window_label: label, slot, window_start, window_end, closes_at });
    tonight.created_at = at.toISOString();
  } else moveUp(tonight, at, 1);
  moveUp(sunday, at, 7);
  moveUp(early, at, 7);
  for (const p of pods)
    p.total_cents = shares.filter((s) => s.pod_id === p.pod_id).reduce((a, s) => a + s.subtotal_cents, 0);
  return { pods, shares };
}

export function demoData() {
  const { pods, shares } = neighborCarts();
  const members = [
    member(DEMO_USER_ID, "Demo Member", "Apt 12F", { brand: "visa", last4: "4417" }),
    ...["n1", "n2", "n3", "n4", "n5"].map((n, i) =>
      member(`demo-${n}`, `Demo Neighbor ${i + 1}`, `Demo unit ${i + 1}`, null),
    ),
  ];
  const cart: CartLine[] = ["oat-milk", "bananas", "large-eggs", "coffee-beans"].map((id, i) => ({
    product_id: id,
    qty: 1,
    unit_price_cents: price(id).price_cents,
    state: "active",
    added_by: "member",
    added_at: `2026-12-12T16:5${i}:00-05:00`,
  }));
  // Five settled carts ($38.11). Joining Tonight adds a pending $5.99, which makes the design's $44.10 over 6 carts.
  const ledger: LedgerEntry[] = [
    led("2026-12-02T19:00:00-05:00", "pod_demo_a", "Weeknight cart", 300, 499, 100),
    led("2026-12-04T19:00:00-05:00", "pod_demo_b", "Friday restock", 300, 499, 100),
    led("2026-12-06T09:00:00-05:00", "pod_demo_c", "Sunday restock", 0, 499, 100),
    led("2026-12-08T09:00:00-05:00", "pod_demo_d", "Sunday restock", 300, 399, 0),
    led("2026-12-10T19:00:00-05:00", "pod_demo_e", "Weeknight cart", 300, 300, 115),
  ];
  const stats: BuildingStats = {
    building_hash: DEMO_BUILDING.hash,
    month: "2026-12",
    saved_cents: 128400,
    carts: 23,
    demo: true,
  };
  return { members, pods, shares, cart, ledger, stats, catalog: SEED_CATALOG, now: DEMO_NOW };
}
export type DemoData = ReturnType<typeof demoData>;
