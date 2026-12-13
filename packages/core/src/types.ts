import { z } from "zod";
import type { BrandId, BrandOption, BrandProduct } from "./brands.ts";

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
export type CartLine = z.infer<typeof CartLineSchema> & {
  /** Set on lines from a brand's site. Groceries are looked up in the catalog instead. */
  brand?: {
    store: BrandId;
    name: string;
    /** Null until the member picks a size or color. */
    option: BrandOption | null;
    options: BrandOption[];
    image_url: string;
    source_url: string;
    fetched_at: string;
  };
};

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
  /** Saved at Whop with the member's consent while paying. Pod only keeps Whop's reference, never the number. */
  saved_card?: { label: string; member_id: string; payment_method_id: string };
  /** From Bilt sign-in, when Bilt shares it. Used only for the member's own order emails. */
  email?: string;
  /** Delivery ZIP for sales tax, from the Bilt lease when Bilt sends one; otherwise POD_DEFAULT_ZIP. */
  zip?: string;
  /** scrypt hash of the member's 6-digit Pod passcode (never the digits), and wrong tries since the last unlock. */
  passcode_hash?: string;
  passcode_fails?: number;
  /** Changes when the passcode is entered correctly, which starts a fresh count of tries. */
  passcode_round?: string;
  /** Cookies only work while they match this, so signing out or locking out ends every old one. */
  session_id?: string;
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
  lines: {
    product_id: string;
    name: string;
    qty: number;
    unit_price_cents: number;
    taxable?: boolean;
    /** Set on brand items, so they can go back in their bag if the order falls through. */
    brand?: CartLine["brand"];
  }[];
  subtotal_cents: number;
  fee_cents: number;
  /** Sales tax on this member's own taxable items and their share of fees. Included in pay_cents. */
  tax_cents?: number;
  /** Rate used, in 1/1000ths of a percent (8875 = 8.875%). */
  tax_rate?: number;
  pay_cents: number;
  saved_cents: number;
  state: ShareState;
  payment_id: string | null;
  /** Earlier Bilt payment pages for this spot that were left open. Refunded if one is ever paid. */
  stray_payments?: string[];
  retry_until: string | null;
  refunded_cents: number;
  /** Typed by the member when they paid. Only for this order's own email, and never sent to any screen. */
  receipt_email?: string;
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
export type AgentId = "planner" | "grocer" | "scout" | "checker" | "buyer";
export interface AgentStep {
  id: AgentId;
  state: "working" | "done" | "failed";
  note: string;
}
export interface PromptJob {
  prompt_id: string;
  user_id: string;
  text: string;
  started_at: string;
  stage: "queued" | "planning" | "finding" | "checking" | "ordering" | "done" | "failed";
  /** The member asked for the whole thing: once the list is ready, Pod joins a cart and pays with their saved card. */
  auto?: boolean;
  /** Set once Pod has tried to order. Empty if nothing could be ordered. */
  orders?: { pod_id: string; title: string; pay_cents: number }[];
  /** The agents that worked on this, in the order they started. */
  agents: AgentStep[];
  added: string[];
  already: string[];
  missing: string[];
  note: string | null;
}
/** One look at a brand's own pages. Products appear one by one while it reads. */
export interface BrandVisit {
  visit_id: string;
  user_id: string;
  store: BrandId;
  /** What they asked for. Null with no url either means they're just browsing the brand. */
  query: string | null;
  url: string | null;
  started_at: string;
  stage: "queued" | "choosing" | "reading" | "done" | "failed";
  products: BrandProduct[];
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
