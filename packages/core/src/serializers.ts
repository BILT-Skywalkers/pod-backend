import { z } from "zod";
import type { BrandVisit, Pod, PromptJob, Share } from "./types.ts";

/**
 * The only shape a pod may take outside the server. Strict: an extra field is an error, not a leak.
 * Never add member names, units, items, counts of members, share IDs or user IDs here.
 */
export const PublicPodSchema = z.strictObject({
  pod_id: z.string(),
  label: z.string(),
  window: z.string(),
  closes_at: z.string(),
  total_cents: z.number().int(),
  minimum_cents: z.number().int(),
  needed_cents: z.number().int().min(0),
  status: z.enum(["OPEN", "LOCKED", "CHARGING", "CHARGED", "ORDERED", "CONFIRMED", "CANCELED"]),
});
export type PublicPod = z.infer<typeof PublicPodSchema>;
export const serializePod = (p: Pod): PublicPod =>
  PublicPodSchema.parse({
    pod_id: p.pod_id,
    label: p.label,
    window: p.window_label,
    closes_at: p.closes_at,
    total_cents: p.total_cents,
    minimum_cents: p.minimum_cents,
    needed_cents: Math.max(0, p.minimum_cents - p.total_cents),
    status: p.status,
  });

export function serializeOwnPrompt(j: PromptJob, viewer_id: string) {
  if (j.user_id !== viewer_id) throw new Error("refusing to serialize another member's prompt");
  const { prompt_id, stage, agents, added, already, missing, note, orders = [] } = j;
  return { prompt_id, stage, agents, added, already, missing, note, orders };
}
export type PublicPrompt = ReturnType<typeof serializeOwnPrompt>;

export function serializeOwnVisit(j: BrandVisit, viewer_id: string) {
  if (j.user_id !== viewer_id) throw new Error("refusing to serialize another member's visit");
  const { visit_id, store, query, stage, products, note, demo } = j;
  return { visit_id, store, query, stage, products, note, demo };
}

/** A member's own share. Throws if asked to serialize someone else's. */
export function serializeOwnShare(s: Share, viewer_id: string) {
  if (s.user_id !== viewer_id) throw new Error("refusing to serialize another member's share");
  const {
    share_id,
    pod_id,
    lines,
    subtotal_cents,
    fee_cents,
    tax_cents = 0,
    pay_cents,
    saved_cents,
    state,
    retry_until,
    refunded_cents,
    bag_no = null,
  } = s;
  return {
    share_id,
    pod_id,
    lines,
    subtotal_cents,
    fee_cents,
    tax_cents,
    pay_cents,
    saved_cents,
    state,
    retry_until,
    refunded_cents,
    bag_no,
    paid_with: /^(mock_)?bilt_/.test(s.payment_id ?? "") ? ("bilt" as const) : ("card" as const),
  };
}
