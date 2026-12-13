import type {
  BrandVisit,
  BuildingStats,
  CartLine,
  DemoData,
  LedgerEntry,
  Member,
  Pod,
  PodOrder,
  Product,
  PromptJob,
  Share,
} from "../../../core/src/index.ts";
import { ConflictError, REPLACEABLE, type PropertyList, type Store } from "./types.ts";

const c = <T>(x: T): T => structuredClone(x);

/** In-process store for DATA_MODE=mock. Same semantics as DynamoStore (shared contract test). */
export class MemoryStore implements Store {
  private members = new Map<string, Member>();
  private carts = new Map<string, Map<string, CartLine>>();
  private pods = new Map<string, Pod>();
  private shares = new Map<string, Share>();
  private prompts = new Map<string, PromptJob>();
  private properties = new Map<string, PropertyList>();
  private visits = new Map<string, BrandVisit>();
  private quotas = new Map<string, number>();
  private orders = new Map<string, PodOrder>();
  private events = new Set<string>();
  private ledger = new Map<string, LedgerEntry>();
  private stats = new Map<string, BuildingStats>();
  private products = new Map<string, Product>();
  private offset = 0;

  private sk = (s: { pod_id: string; user_id: string }) => `${s.pod_id}|${s.user_id}`;
  private pk = (p: { building_hash: string; pod_id: string }) => `${p.building_hash}|${p.pod_id}`;
  private cart = (u: string) => this.carts.get(u) ?? this.carts.set(u, new Map()).get(u)!;

  async getMember(u: string) {
    return c(this.members.get(u) ?? null);
  }
  async putMember(m: Member) {
    this.members.set(m.user_id, c(m));
  }
  async listCart(u: string) {
    return [...this.cart(u).values()].map(c).sort((a, b) => a.added_at.localeCompare(b.added_at));
  }
  async putCartLine(u: string, l: CartLine) {
    this.cart(u).set(l.product_id, c(l));
  }
  async deleteCartLine(u: string, id: string) {
    this.cart(u).delete(id);
  }

  async listPods(b: string) {
    return [...this.pods.values()].filter((p) => p.building_hash === b).map(c);
  }
  async getPod(building_hash: string, pod_id: string) {
    return c(this.pods.get(this.pk({ building_hash, pod_id })) ?? null);
  }
  async createPod(p: Pod) {
    if (this.pods.has(this.pk(p))) throw new ConflictError("pod exists");
    this.pods.set(this.pk(p), c(p));
  }
  async setPodStatus(
    p: Pick<Pod, "building_hash" | "pod_id">,
    from: Pod["status"][],
    to: Pod["status"],
    run_id?: string,
  ) {
    const x = this.pods.get(this.pk(p));
    if (!x || !from.includes(x.status) || (to !== "LOCKED" && run_id && x.run_id !== run_id))
      throw new ConflictError(`pod is not ${from.join("/")}`);
    x.status = to;
    if (to === "LOCKED") x.run_id = run_id;
  }
  async closeSooner(p: Pick<Pod, "building_hash" | "pod_id">, closes_at: Date) {
    const x = this.pods.get(this.pk(p));
    if (!x || x.status !== "OPEN" || Date.parse(x.closes_at) <= closes_at.getTime()) return false;
    x.closes_at = closes_at.toISOString();
    return true;
  }

  async getShare(pod_id: string, user_id: string) {
    return c(this.shares.get(this.sk({ pod_id, user_id })) ?? null);
  }
  async listShares(pod_id: string) {
    return [...this.shares.values()].filter((s) => s.pod_id === pod_id).map(c);
  }
  async createShare(s: Share) {
    const old = this.shares.get(this.sk(s));
    if (old && !REPLACEABLE.includes(old.state)) throw new ConflictError("share exists");
    this.shares.set(this.sk(s), c(s));
  }
  async holdShare(k: Pick<Share, "share_id" | "pod_id" | "user_id" | "building_hash">, payment_id: string) {
    const s = this.shares.get(this.sk(k));
    const p = this.pods.get(this.pk(k));
    const open = p?.status === "OPEN" || (p?.status === "LOCKED" && !!s?.retry_until);
    if (!s || !p || !open || s.share_id !== k.share_id || !["OPEN", "RETRY"].includes(s.state))
      throw new ConflictError("cannot hold");
    Object.assign(s, { state: "HELD", payment_id, retry_until: null });
    p.total_cents += s.subtotal_cents;
  }
  async releaseShare(k: Pick<Share, "pod_id" | "user_id" | "building_hash">, to: "RELEASED" | "DROPPED") {
    const s = this.shares.get(this.sk(k));
    const p = this.pods.get(this.pk(k));
    if (!s || !p || s.state !== "HELD") throw new ConflictError("cannot release");
    s.state = to;
    p.total_cents -= s.subtotal_cents;
  }
  async setShareState(...[k, from, to, patch = {}]: Parameters<Store["setShareState"]>) {
    const s = this.shares.get(this.sk(k));
    if (!s || !from.includes(s.state)) throw new ConflictError(`share is not ${from.join("/")}`);
    Object.assign(s, patch, { state: to });
  }

  async claimEvent(id: string) {
    return !this.events.has(id) && !!this.events.add(id);
  }
  async unclaimEvent(id: string) {
    this.events.delete(id);
  }
  /** Nothing to remember: a restart resets this store. */
  async addRealBuilding() {}
  async getProperties(name_ref: string) {
    return c(this.properties.get(name_ref) ?? { known: [], version: 0 });
  }
  async putProperties(name_ref: string, l: PropertyList) {
    if ((this.properties.get(name_ref)?.version ?? 0) !== l.version) throw new ConflictError("properties changed");
    this.properties.set(name_ref, c({ known: l.known, version: l.version + 1 }));
  }
  async getPrompt(u: string, id: string) {
    return c(this.prompts.get(`${u}|${id}`) ?? null);
  }
  async putPrompt(j: PromptJob) {
    this.prompts.set(`${j.user_id}|${j.prompt_id}`, c(j));
  }
  async getVisit(u: string, id: string) {
    return c(this.visits.get(`${u}|${id}`) ?? null);
  }
  async putVisit(j: BrandVisit) {
    this.visits.set(`${j.user_id}|${j.visit_id}`, c(j));
  }
  async takeQuota(name: string, max: number) {
    const used = this.quotas.get(name) ?? 0;
    if (used >= max) return false;
    this.quotas.set(name, used + 1);
    return true;
  }
  async listLedger(u: string) {
    return [...this.ledger.values()]
      .filter((e) => e.user_id === u)
      .map(c)
      .sort((a, b) => b.at.localeCompare(a.at));
  }
  async putLedger(e: LedgerEntry) {
    this.ledger.set(`${e.user_id}|${e.at}`, c(e));
  }
  async deleteLedger(u: string, at: string) {
    this.ledger.delete(`${u}|${at}`);
  }
  async getOrder(pod_id: string) {
    return c(this.orders.get(pod_id) ?? null);
  }
  async putOrder(o: PodOrder) {
    this.orders.set(o.pod_id, c(o));
  }
  async addBuildingStats(building_hash: string, month: string, saved_cents: number) {
    const k = `${building_hash}|${month}`;
    const s = this.stats.get(k) ?? { building_hash, month, saved_cents: 0, carts: 0, demo: false };
    this.stats.set(k, { ...s, saved_cents: s.saved_cents + saved_cents, carts: s.carts + 1 });
  }
  async getBuildingStats(b: string, month: string) {
    return c(this.stats.get(`${b}|${month}`) ?? null);
  }
  async listProducts() {
    return [...this.products.values()];
  }
  async getClockOffset() {
    return this.offset;
  }

  async seed(d: DemoData, offset: number) {
    for (const m of d.members) {
      this.members.set(m.user_id, c(m));
      this.carts.delete(m.user_id);
    }
    for (const [k, e] of this.ledger) if (d.members.some((m) => m.user_id === e.user_id)) this.ledger.delete(k);
    for (const [k, p] of this.pods)
      if (p.building_hash === d.stats.building_hash) {
        this.pods.delete(k);
        this.orders.delete(p.pod_id);
        for (const [sk, s] of this.shares) if (s.pod_id === p.pod_id) this.shares.delete(sk);
      }
    for (const p of d.pods) this.pods.set(this.pk(p), c(p));
    for (const s of d.shares) this.shares.set(this.sk(s), c(s));
    for (const l of d.cart) this.cart(d.members[0]!.user_id).set(l.product_id, c(l));
    for (const e of d.ledger) await this.putLedger(e);
    for (const p of d.catalog) this.products.set(p.product_id, c(p));
    this.stats.set(`${d.stats.building_hash}|${d.stats.month}`, c(d.stats));
    this.offset = offset;
  }
}
