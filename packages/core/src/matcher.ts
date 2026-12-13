import type { Pod, Slot } from "./types.ts";

export const MIN_LEAD_MS = 15 * 60_000;
/** A cart that is only open for minutes can be joined closer to its end: up to the last eighth of its time. */
export const joinLeadMs = (p: Pick<Pod, "created_at" | "closes_at">) =>
  Math.min(MIN_LEAD_MS, (Date.parse(p.closes_at) - Date.parse(p.created_at)) / 8);
export interface MatchInput {
  now: Date;
  building_hash: string;
  store: string;
  cart_cents: number;
  accepted_slots: readonly Slot[];
  preferred_slot: Slot | null;
}
export interface ScoredPod {
  pod: Pod;
  score: number;
  completes: boolean;
}

/** score = 2*completes + min(t+b, m)/m - 0.1*hours_to_close + 0.5*window_match */
export function scorePod(pod: Pod, i: Pick<MatchInput, "now" | "cart_cents" | "preferred_slot">): ScoredPod {
  const after = pod.total_cents + i.cart_cents;
  const completes = after >= pod.minimum_cents;
  const fill = pod.minimum_cents === 0 ? 1 : Math.min(after, pod.minimum_cents) / pod.minimum_cents;
  const hours = (Date.parse(pod.closes_at) - i.now.getTime()) / 3_600_000;
  const score = (completes ? 2 : 0) + fill - 0.1 * hours + (pod.slot === i.preferred_slot ? 0.5 : 0);
  return { pod, score, completes };
}

export function matchPods(pods: readonly Pod[], i: MatchInput): { best: ScoredPod | null; alternatives: ScoredPod[] } {
  const ranked = pods
    .filter(
      (p) =>
        p.kind === "shared" &&
        p.status === "OPEN" &&
        p.building_hash === i.building_hash &&
        p.store === i.store &&
        i.accepted_slots.includes(p.slot) &&
        Date.parse(p.closes_at) - i.now.getTime() >= joinLeadMs(p),
    )
    .map((p) => scorePod(p, i))
    .sort(
      (a, b) =>
        (Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : 0) ||
        Date.parse(a.pod.created_at) - Date.parse(b.pod.created_at) ||
        a.pod.pod_id.localeCompare(b.pod.pod_id),
    );
  return { best: ranked[0] ?? null, alternatives: ranked.slice(1, 3) };
}
