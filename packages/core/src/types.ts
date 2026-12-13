import { z } from "zod";

const cents = z.number().int();
export const CategorySchema = z.enum([
  "produce",
  "dairy",
  "bakery",
  "household",
  "pantry",
  "drinks",
  "snacks",
  "frozen",
]);
export type Category = z.infer<typeof CategorySchema>;

export const ProductSchema = z.object({
  product_id: z.string(),
  name: z.string(),
  size: z.string(),
  price_cents: cents.positive(),
  category: CategorySchema,
  keywords: z.array(z.string()).default([]),
  icon: z.string(),
  in_stock: z.boolean().default(true),
  source: z.enum(["seed", "string"]).default("seed"),
  source_url: z.string().nullable().default(null),
  fetched_at: z.string().nullable().default(null),
});
export type Product = z.infer<typeof ProductSchema>;

export const CartLineSchema = z.object({
  product_id: z.string(),
  qty: z.number().int().min(1).max(50),
  unit_price_cents: cents.positive(),
  /** "review" = an agent added it and the member hasn't confirmed it yet. */
  state: z.enum(["active", "review"]).default("active"),
  added_by: z.enum(["member", "agent"]).default("member"),
  added_at: z.string(),
});
export type CartLine = z.infer<typeof CartLineSchema>;

export type Slot = "early_morning" | "morning" | "midday" | "evening" | "weekend";
export interface Member {
  user_id: string;
  name: string;
  unit: string;
  building_hash: string;
  building_name: string;
  dropoff: string;
  accepted_slots: Slot[];
  preferred_slot: Slot | null;
  card: { brand: string; last4: string } | null;
  /** From Bilt sign-in, when Bilt shares it. Used only for the member's own order emails. */
  email?: string;
  /** scrypt hash of the member's 6-digit Pod passcode (never the digits), and wrong tries since the last unlock. */
  passcode_hash?: string;
  passcode_fails?: number;
  demo: boolean;
}

/** LOCKED still admits members inside their 15-minute card retry; from CHARGING on, nobody gets in. */
export type PodStatus = "OPEN" | "LOCKED" | "CHARGING" | "CHARGED" | "ORDERED" | "CONFIRMED" | "CANCELED";
export interface Pod {
  pod_id: string;
  building_hash: string;
  building_name: string;
  store: string;
  label: string;
  window_label: string;
  slot: Slot;
  window_start: string;
  window_end: string;
  closes_at: string;
  created_at: string;
  /** Sum of HELD/CHARGED share subtotals. Only changed by conditional writes. */
  total_cents: number;
  minimum_cents: number;
  free_delivery_at_cents: number | null;
  status: PodStatus;
  /** The lifecycle run that locked this pod. Only that run may move it further. */
  run_id?: string;
  kind: "shared" | "alone";
  demo: boolean;
}

export type ShareState =
  "OPEN" | "HELD" | "CHARGED" | "PARTLY_REFUNDED" | "REFUNDED" | "RELEASED" | "RETRY" | "DROPPED" | "RELEASE_DUE";
export interface Share {
  share_id: string;
  pod_id: string;
  building_hash: string;
  user_id: string;
  lines: { product_id: string; name: string; qty: number; unit_price_cents: number }[];
  subtotal_cents: number;
  fee_cents: number;
  pay_cents: number;
  saved_cents: number;
  state: ShareState;
  payment_id: string | null;
  retry_until: string | null;
  refunded_cents: number;
  /** Set when the order is confirmed, in join order. */
  bag_no?: number;
  joined_at: string;
  demo: boolean;
}

export interface PodOrder {
  pod_id: string;
  run_id: string;
  attempt: number;
  session_id: string;
  status: "pending" | "confirmed" | "failed";
  placed_at: string;
}
export interface LedgerEntry {
  user_id: string;
  at: string;
  pod_id: string;
  label: string;
  small_order_skipped_cents: number;
  /** Net of the member's share fee, so the three parts add up to saved_cents. */
  delivery_skipped_cents: number;
  offers_cents: number;
  saved_cents: number;
  status: "pending" | "saved";
  demo: boolean;
}
export interface PromptJob {
  prompt_id: string;
  user_id: string;
  text: string;
  stage: "queued" | "planning" | "finding" | "checking" | "done" | "failed";
  added: string[];
  already: string[];
  missing: string[];
  note: string | null;
}
export interface PriceCheck {
  check_id: string;
  user_id: string;
  zip: string;
  started_at: string;
  stage: "queued" | "opening" | "searching" | "matching" | "done" | "failed";
  looking_for: string | null;
  /** Live view of the browser while it works. View only. */
  watch_url: string | null;
  replay_url: string | null;
  items: {
    product_id: string;
    name: string;
    size: string;
    qty: number;
    /** Ours, each, when the check started. */
    pod_price_cents: number;
    found: { name: string; price_cents: number; url: string } | null;
  }[];
  store_name: string | null;
  source_url: string | null;
  fetched_at: string | null;
  items_cents: number;
  delivery_cents: number | null;
  minimum_cents: number | null;
  total_cents: number | null;
  note: string | null;
  demo: boolean;
}
export interface BuildingStats {
  building_hash: string;
  month: string;
  saved_cents: number;
  carts: number;
  demo: boolean;
}
