import type {
  BuildingRef,
  BrandVisit,
  BuildingStats,
  CartLine,
  DemoData,
  LedgerEntry,
  Member,
  Pod,
  PodOrder,
  PodStatus,
  Product,
  Property,
  PromptJob,
  Share,
  ShareState,
} from "../../../core/src/index.ts";

/** Thrown when a conditional write loses: the caller re-reads and decides. */
export class ConflictError extends Error {}

/** States with no hold or charge behind them. An OPEN share may have a hold in flight, so it must be settled first. */
export const REPLACEABLE: ShareState[] = ["RETRY", "RELEASED", "DROPPED"];

export interface PropertyList {
  known: Property[];
  version: number;
}
export interface Store {
  /** Properties Pod has seen under one building name (a hash of it). */
  getProperties(name_ref: string): Promise<PropertyList>;
  /** Saves only if nobody changed the list since `version`; ConflictError otherwise. */
  putProperties(name_ref: string, list: PropertyList): Promise<void>;

  getMember(user_id: string): Promise<Member | null>;
  putMember(m: Member): Promise<void>;

  listCart(user_id: string): Promise<CartLine[]>;
  putCartLine(user_id: string, line: CartLine): Promise<void>;
  deleteCartLine(user_id: string, product_id: string): Promise<void>;

  listPods(building_hash: string): Promise<Pod[]>;
  getPod(building_hash: string, pod_id: string): Promise<Pod | null>;
  createPod(p: Pod): Promise<void>;
  /** Moves a pod between states only if it is currently in one of `from`. Locking records run_id; later moves need it. */
  setPodStatus(
    p: Pick<Pod, "building_hash" | "pod_id">,
    from: PodStatus[],
    to: PodStatus,
    run_id?: string,
  ): Promise<void>;
  /** Brings an open cart's closing time forward. Never moves it later. False if it was already closing by then. */
  closeSooner(p: Pick<Pod, "building_hash" | "pod_id">, closes_at: Date): Promise<boolean>;

  /** Remembers a building someone signed in to with Bilt, so the demo reset can find it. */
  addRealBuilding(b: BuildingRef): Promise<void>;

  getShare(pod_id: string, user_id: string): Promise<Share | null>;
  listShares(pod_id: string): Promise<Share[]>;
  /** One share per member per pod. Replaces an earlier attempt only if no money is attached to it. */
  createShare(s: Share): Promise<void>;
  /** OPEN|RETRY -> HELD and pod total += subtotal, atomically, while the pod is OPEN (or LOCKED, inside a retry window). */
  holdShare(s: Pick<Share, "share_id" | "pod_id" | "user_id" | "building_hash">, payment_id: string): Promise<void>;
  /** HELD -> RELEASED|DROPPED and pod total -= subtotal, atomically. */
  releaseShare(s: Pick<Share, "pod_id" | "user_id" | "building_hash">, to: "RELEASED" | "DROPPED"): Promise<void>;
  /** Any other state change; never touches the pod total. */
  setShareState(
    s: Pick<Share, "pod_id" | "user_id">,
    from: ShareState[],
    to: ShareState,
    patch?: Partial<Pick<Share, "payment_id" | "retry_until" | "refunded_cents" | "stray_payments" | "bag_no">>,
  ): Promise<void>;

  /** True the first time an event ID is seen, false on every repeat. */
  claimEvent(event_id: string): Promise<boolean>;
  /** Forgets a claim whose handling failed, so the sender's retry is processed. */
  unclaimEvent(event_id: string): Promise<void>;

  getPrompt(user_id: string, prompt_id: string): Promise<PromptJob | null>;
  putPrompt(j: PromptJob): Promise<void>;
  getVisit(user_id: string, visit_id: string): Promise<BrandVisit | null>;
  putVisit(j: BrandVisit): Promise<void>;
  /** Counts one use of `name`. False once `max` is reached, so a public demo can't run up a bill. */
  takeQuota(name: string, max: number): Promise<boolean>;

  listLedger(user_id: string): Promise<LedgerEntry[]>;
  putLedger(e: LedgerEntry): Promise<void>;
  deleteLedger(user_id: string, at: string): Promise<void>;
  getOrder(pod_id: string): Promise<PodOrder | null>;
  putOrder(o: PodOrder): Promise<void>;
  addBuildingStats(building_hash: string, month: string, saved_cents: number): Promise<void>;
  getBuildingStats(building_hash: string, month: string): Promise<BuildingStats | null>;
  listProducts(): Promise<Product[]>;
  /** Milliseconds to add to real time, so the demo can run at any hour. */
  getClockOffset(): Promise<number>;
  /** Loads demo data, replacing earlier copies of the same demo records. */
  seed(d: DemoData, clock_offset_ms: number): Promise<void>;
}
