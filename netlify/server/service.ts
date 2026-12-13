import {
  ConflictError,
  type Adapters,
  type HoldResult,
  type PodCloser,
  type PaymentStatus,
} from "../../packages/adapters/src/index.ts";
import {
  DEFAULT_FEES,
  STORE,
  matchPods,
  pointsEstimate,
  quoteAlone,
  quoteShare,
  sameWindow,
  searchCatalog,
  serializeOwnPriceCheck,
  serializeOwnPrompt,
  serializeOwnShare,
  serializePod,
  subtotalCents,
  upcomingWindows,
  type CartLine,
  type DeliveryWindow,
  type Member,
  type Pod,
  type Product,
  type PriceCheck,
  type PromptJob,
  type Share,
  type ShareState,
} from "../../packages/core/src/index.ts";

export class ApiError extends Error {
  code: string;
  status: 400 | 401 | 404 | 409 | 429;
  retryable: boolean;
  constructor(status: 400 | 401 | 404 | 409 | 429, code: string, message: string, retryable = false) {
    super(message);
    Object.assign(this, { status, code, retryable });
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}
const ACTIVE: ShareState[] = ["OPEN", "RETRY", "HELD", "CHARGED", "PARTLY_REFUNDED"];
const FREE_DELIVERY_CENTS = 7500;
/** The demo is public, so cap what it can spend on Claude. */
const PROMPTS_PER_HOUR = 40;
const PROMPTS_PER_DAY = 300;
const CHECKS_PER_HOUR = 12;
const CHECKS_PER_DAY = 40;
/** Same placeholder as the billing address, until the lease address is available. */
const ZIP = "10001";
const OVER = new Set<PriceCheck["stage"]>(["done", "failed"]);
/** Still going. One that has run this long has died, so it doesn't block the next. */
const checking = (j: PriceCheck) => !OVER.has(j.stage) && Date.now() - Date.parse(j.started_at) < 4 * 60_000;
const RETRY_MS = 15 * 60_000;
const MAX_SAVING =
  DEFAULT_FEES.small_order_fee_cents + DEFAULT_FEES.delivery_fee_cents - DEFAULT_FEES.free_delivery_share_fee_cents;
const keyOf = (p: Pod) => ({ building_hash: p.building_hash, pod_id: p.pod_id });
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
const CATEGORIES = [
  { slug: "produce", label: "Produce" },
  { slug: "dairy", label: "Dairy" },
  { slug: "bakery", label: "Bakery" },
  { slug: "household", label: "Household" },
  { slug: "pantry", label: "Pantry" },
  { slug: "drinks", label: "Drinks" },
  { slug: "snacks", label: "Snacks" },
  { slug: "frozen", label: "Frozen" },
];
const BUY_AGAIN = ["oat-milk", "bananas", "large-eggs", "coffee-beans", "sourdough-loaf", "greek-yogurt"];

export function createService(
  a: Adapters,
  closer: PodCloser | null = a.closer,
  startPrompt?: (j: PromptJob) => void | Promise<void>,
  startCheck?: (j: PriceCheck) => void | Promise<void>,
) {
  const { store, whop } = a;
  let products: Promise<Map<string, Product>> | undefined;
  const catalog = () =>
    (products ??= store.listProducts().then(
      (ps) => new Map(ps.map((p) => [p.product_id, p])),
      (e) => {
        products = undefined;
        throw e;
      },
    ));
  const now = async () => new Date(Date.now() + (await store.getClockOffset()));

  async function member(user_id: string): Promise<Member> {
    const m = await store.getMember(user_id);
    if (!m) throw new ApiError(401, "signed_out", "Sign in to continue.");
    return m;
  }
  const publicProduct = (p: Product) => ({
    product_id: p.product_id,
    name: p.name,
    size: p.size,
    price_cents: p.price_cents,
    category: p.category,
    icon: p.icon,
    in_stock: p.in_stock,
  });

  /** Lines at today's catalog price. Products that left the catalog are dropped. */
  async function cartLines(user_id: string) {
    const [lines, cat] = await Promise.all([store.listCart(user_id), catalog()]);
    return lines.flatMap((l) => {
      const p = cat.get(l.product_id);
      return p
        ? [
            {
              ...publicProduct(p),
              qty: l.qty,
              unit_price_cents: p.price_cents,
              line_cents: l.qty * p.price_cents,
              state: l.state,
            },
          ]
        : [];
    });
  }
  async function cart(user_id: string) {
    const lines = await cartLines(user_id);
    return {
      store: "Gopuff",
      count: lines.reduce((n, l) => n + l.qty, 0),
      needs_review: lines.some((l) => l.state === "review"),
      lines,
      alone: quoteAlone(subtotalCents(lines)),
    };
  }

  async function changeLine(
    user_id: string,
    product_id: string,
    change: (old: CartLine | undefined) => Partial<CartLine>,
  ) {
    await member(user_id);
    const p = (await catalog()).get(product_id);
    if (!p) throw new ApiError(404, "unknown_product", "That item isn't in the store.");
    const old = (await store.listCart(user_id)).find((l) => l.product_id === product_id);
    const next: CartLine = {
      product_id,
      qty: 1,
      state: "active",
      added_by: "member",
      added_at: (await now()).toISOString(),
      ...old,
      unit_price_cents: p.price_cents,
      ...change(old),
    };
    if (next.qty <= 0) await store.deleteCartLine(user_id, product_id);
    else await store.putCartLine(user_id, { ...next, qty: Math.min(next.qty, 50) });
    return cart(user_id);
  }

  const openPods = async (m: Member, at: Date) =>
    (await store.listPods(m.building_hash)).filter(
      (p) => p.kind === "shared" && p.status === "OPEN" && Date.parse(p.closes_at) > at.getTime(),
    );

  async function matches(user_id: string) {
    const [m, c, at] = await Promise.all([member(user_id), cart(user_id), now()]);
    const subtotal = c.alone.subtotal_cents;
    if (!subtotal) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
    const pods = await openPods(m, at);
    const mine = new Set<string>();
    await Promise.all(
      pods.map(async (p) => {
        const s = await store.getShare(p.pod_id, user_id);
        if (s && s.state !== "OPEN" && s.state !== "RETRY" && s.state !== "DROPPED" && s.state !== "RELEASED")
          mine.add(p.pod_id);
      }),
    );
    const { best, alternatives } = matchPods(
      pods.filter((p) => !mine.has(p.pod_id)),
      {
        now: at,
        building_hash: m.building_hash,
        store: STORE,
        cart_cents: subtotal,
        accepted_slots: m.accepted_slots,
        preferred_slot: m.preferred_slot,
      },
    );
    const option = (p: Pod) => {
      const q = quoteShare(subtotal, p);
      return {
        ...serializePod(p),
        building: p.building_name,
        from_neighbors_cents: p.total_cents,
        you_add_cents: subtotal,
        cart_total_after_cents: q.cart_total_after_cents,
        needed_after_cents: Math.max(0, p.minimum_cents - q.cart_total_after_cents),
        you_pay_cents: q.pay_cents,
        saved_cents: q.saved_cents,
        free_delivery: q.free_delivery,
      };
    };
    const windows = upcomingWindows(at);
    const choice = (w: DeliveryWindow) => {
      const into = pods.find((p) => sameWindow(p, w));
      const you_pay_cents = into
        ? quoteShare(subtotal, into).pay_cents
        : quoteShare(subtotal, { total_cents: 0, free_delivery_at_cents: FREE_DELIVERY_CENTS }).pay_cents;
      return { id: w.id, label: w.label, you_pay_cents };
    };
    const today = windows.filter((w) => w.slot === "evening" && !pods.some((p) => sameWindow(p, w)));
    return {
      cart_subtotal_cents: subtotal,
      alone: c.alone,
      best_match: best && option(best.pod),
      open_carts: alternatives.map((x) => option(x.pod)),
      schedule: { choices: windows.filter((w) => w.slot !== "evening").map(choice), saved_up_to_cents: MAX_SAVING },
      new_cart: { choices: today.map(choice), saved_up_to_cents: MAX_SAVING },
    };
  }

  /** Runs when Whop confirms a hold: directly on the mock, from the webhook when live. */
  async function confirmHold(s: Share, payment_id: string) {
    try {
      await store.holdShare(s, payment_id);
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      const current = await store.getShare(s.pod_id, s.user_id);
      if (current?.state === "HELD" && current.payment_id === payment_id) return; // already handled
      if (current?.share_id === s.share_id)
        await store.setShareState(s, ["OPEN", "RETRY"], "RELEASE_DUE", { payment_id });
      throw new ApiError(409, "cart_closed", "That cart just closed. Your hold will be released.", true);
    }
    const alone = quoteAlone(s.subtotal_cents);
    const pod = await store.getPod(s.building_hash, s.pod_id);
    if (pod?.kind === "shared")
      await store.putLedger({
        user_id: s.user_id,
        at: s.joined_at,
        pod_id: s.pod_id,
        label: pod.label,
        small_order_skipped_cents: alone.small_order_fee_cents,
        delivery_skipped_cents: alone.delivery_fee_cents - s.fee_cents,
        offers_cents: 0,
        saved_cents: s.saved_cents,
        status: "pending",
        demo: s.demo,
      });
    await Promise.all(s.lines.map((l) => store.deleteCartLine(s.user_id, l.product_id)));
    // An order on its own has nobody to wait for. If this fails, the pod's schedule still closes it.
    if (pod?.kind === "alone")
      await closer?.closeNow({ ...keyOf(pod), force: true }).catch((e) => console.error("close failed", s.pod_id, e));
  }

  const failShare = async (s: Share) =>
    store.setShareState(s, ["OPEN"], "RETRY", {
      // Past the deadline the window is already running, and another decline must not extend it.
      retry_until: s.retry_until ?? new Date((await now()).getTime() + RETRY_MS).toISOString(),
    });

  /** Moves an OPEN share to match what Whop says. Safe to call repeatedly. */
  async function settle(s: Share, payment_id: string, status: PaymentStatus) {
    if (status === "authorized") await confirmHold(s, payment_id);
    else if (status === "failed" || status === "voided") await failShare(s);
    else if (status === "paid") {
      console.error("payment was charged instead of held", s.share_id);
      await store.setShareState(s, ["OPEN"], "RELEASE_DUE");
    }
  }
  async function refresh(s: Share): Promise<PaymentStatus | null> {
    if (s.state !== "OPEN" || !s.payment_id) return null;
    const status = await whop.getStatus(s.payment_id);
    try {
      await settle(s, s.payment_id, status);
    } catch (e) {
      // Another request settled it first, or the cart closed and the share is now marked for release.
      if (!(e instanceof ConflictError || e instanceof ApiError)) throw e;
    }
    return status;
  }
  /** Before a second attempt, makes sure the first can't also end up holding money. */
  async function clearUnsettled(user_id: string, pod_id: string) {
    const s = await store.getShare(pod_id, user_id);
    if (s?.state !== "OPEN") return;
    const status = await refresh(s);
    const abandoned =
      status === "requires_action" || (status === null && (await now()).getTime() - Date.parse(s.joined_at) > 60_000);
    if (abandoned) await failShare(s);
    else if (status === null || status === "pending")
      throw new ApiError(409, "payment_pending", "We're still checking your card. Give it a few seconds.", true);
  }

  async function pay(m: Member, pod: Pod, token?: string) {
    const c = await cart(m.user_id);
    if (!c.lines.length) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
    if (c.needs_review) throw new ApiError(409, "review_needed", "Review the items that were added for you first.");
    const at = await now();
    let grace: string | null = null;
    if (pod.status !== "OPEN" || Date.parse(pod.closes_at) <= at.getTime()) {
      const mine = await store.getShare(pod.pod_id, m.user_id);
      const inWindow = mine?.retry_until && Date.parse(mine.retry_until) > at.getTime() ? mine.retry_until : null;
      if (!inWindow || !["OPEN", "LOCKED"].includes(pod.status))
        throw new ApiError(409, "cart_closed", "That cart just closed. Pick another one.", true);
      grace = inWindow;
    }
    const subtotal = c.alone.subtotal_cents;
    const q =
      pod.kind === "alone"
        ? { fee_cents: c.alone.fees_cents, pay_cents: c.alone.total_cents, saved_cents: 0 }
        : quoteShare(subtotal, pod);
    await clearUnsettled(m.user_id, pod.pod_id);
    const share: Share = {
      share_id: newId("shr"),
      pod_id: pod.pod_id,
      building_hash: pod.building_hash,
      user_id: m.user_id,
      lines: c.lines.map(({ product_id, name, qty, unit_price_cents }) => ({
        product_id,
        name,
        qty,
        unit_price_cents,
      })),
      subtotal_cents: subtotal,
      fee_cents: q.fee_cents,
      pay_cents: q.pay_cents,
      saved_cents: q.saved_cents,
      state: "OPEN",
      payment_id: null,
      retry_until: grace,
      refunded_cents: 0,
      joined_at: at.toISOString(),
      demo: m.demo,
    };
    try {
      await store.createShare(share);
    } catch (e) {
      if (e instanceof ConflictError)
        throw new ApiError(409, "already_joined", "You're already in that cart. Pick another one for this order.");
      throw e;
    }
    let hold: HoldResult;
    try {
      hold = await whop.createHold({
        share_id: share.share_id,
        pod_id: pod.pod_id,
        amount_cents: share.pay_cents,
        idempotency_key: `hold_${share.share_id}`,
        ...(token && { confirmation_token: token }),
      });
    } catch (e) {
      console.error("hold failed", share.share_id, e instanceof Error ? e.message : e);
      await failShare(share);
      throw new ApiError(409, "payment_failed", "We couldn't place a hold on your card. Please try again.", true);
    }
    try {
      await store.setShareState(share, ["OPEN"], "OPEN", { payment_id: hold.payment_id });
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      // The cart closed while Whop was answering. Hand the hold to the workflow to release.
      await store.setShareState(share, ["DROPPED"], "RELEASE_DUE", { payment_id: hold.payment_id });
      throw new ApiError(409, "cart_closed", "That cart just closed. Your hold will be released.", true);
    }
    if (hold.amount_cents !== null && hold.amount_cents !== share.pay_cents) {
      console.error("hold amount mismatch", share.share_id, hold.amount_cents, share.pay_cents);
      await store.setShareState(share, ["OPEN"], "RELEASE_DUE");
      throw new ApiError(409, "amount_mismatch", "The hold didn't match your total, so we're releasing it.");
    }
    let status = hold.status;
    for (let i = 0; status === "pending" && i < 8; i++) {
      await new Promise((r) => setTimeout(r, 750));
      status = await whop.getStatus(hold.payment_id);
    }
    await settle(share, hold.payment_id, status);
    return {
      ...(await order(m.user_id, pod.pod_id)),
      // Set only when the member's bank wants one more step from them.
      action_secret: status === "requires_action" ? hold.client_secret : null,
    };
  }

  async function order(user_id: string, pod_id: string) {
    const m = await member(user_id);
    const before = await store.getShare(pod_id, user_id);
    if (before) await refresh(before);
    const [pod, share] = await Promise.all([store.getPod(m.building_hash, pod_id), store.getShare(pod_id, user_id)]);
    if (!pod || !share) throw new ApiError(404, "not_found", "We couldn't find that order.");
    return {
      pod: serializePod(pod),
      kind: pod.kind,
      share: serializeOwnShare(share, user_id),
      dropoff: m.dropoff,
      // The seeded card is sample data, so never show it next to a real hold.
      card: whop.mode === "mock" ? m.card : null,
      bilt_points_estimate: pointsEstimate(share.pay_cents),
      /** The building order waits on Bilt's hosted page. Pod pays it once for everyone; in the demo, a member does. */
      bilt_pay:
        a.checkout.mode === "live" &&
        pod.status === "CHARGED" &&
        share.state === "CHARGED" &&
        (await store.getOrder(pod_id))?.status === "pending",
    };
  }

  /** Without a schedule the pod would never close, so a failure here stops the order before any hold. */
  const scheduleClose = async (p: Pod) =>
    closer?.schedule(keyOf(p), new Date(Date.parse(p.closes_at) - (await store.getClockOffset())));

  async function openPod(m: Member, w: DeliveryWindow, at: Date): Promise<Pod> {
    const taken = (await openPods(m, at)).find((p) => sameWindow(p, w) && p.store === STORE);
    if (taken) return taken;
    // The ID comes from the window, so two neighbors opening it at once land in the same cart.
    const pod: Pod = {
      pod_id: `pod_${m.building_hash.slice(-12)}_${w.id.replace(/\D/g, "")}`,
      building_hash: m.building_hash,
      building_name: m.building_name,
      store: STORE,
      label: w.label,
      window_label: w.label,
      slot: w.slot,
      window_start: w.window_start,
      window_end: w.window_end,
      closes_at: w.closes_at,
      created_at: at.toISOString(),
      total_cents: 0,
      minimum_cents: DEFAULT_FEES.small_order_minimum_cents,
      free_delivery_at_cents: FREE_DELIVERY_CENTS,
      status: "OPEN",
      kind: "shared",
      demo: m.demo,
    };
    try {
      await store.createPod(pod);
      await scheduleClose(pod);
      return pod;
    } catch (e) {
      const existing = e instanceof ConflictError ? await store.getPod(m.building_hash, pod.pod_id) : null;
      if (existing) return existing;
      throw e;
    }
  }

  return {
    /** Public settings for the card form. The secret key never leaves the server. */
    async paymentConfig(user_id: string) {
      const m = await member(user_id);
      return {
        mode: whop.mode,
        account_id: whop.accountId,
        environment: "sandbox" as const,
        // Whop needs a full billing address for cards. This one is a placeholder for the demo building;
        // use the member's lease address once Bilt sign-in is live.
        billing: {
          name: m.name,
          address: {
            country: "US",
            line1: `${m.building_name}, ${m.unit}`,
            city: "New York",
            state: "NY",
            postal_code: ZIP,
          },
        },
      };
    },
    /**
     * A payment changed at Whop. The event only says which share to look at: the state always comes from asking Whop,
     * so late, repeated or out-of-order events can't do harm.
     */
    async paymentChanged(e: { payment_id: string; pod_id: string; share_id: string }) {
      const s = (await store.listShares(e.pod_id)).find((x) => x.share_id === e.share_id);
      if (!s) {
        console.error("payment without a matching share", e.payment_id, e.share_id);
        return "unmatched" as const;
      }
      if (s.payment_id && s.payment_id !== e.payment_id) return "ignored" as const;
      await refresh({ ...s, payment_id: e.payment_id });
      return "handled" as const;
    },
    async home(user_id: string) {
      const [m, c, cat, ledger, at] = await Promise.all([
        member(user_id),
        cart(user_id),
        catalog(),
        store.listLedger(user_id),
        now(),
      ]);
      const month = ledger.filter((e) => e.at.slice(0, 7) === at.toISOString().slice(0, 7));
      return {
        building: m.building_name,
        unit: m.unit,
        /** The sample resident says so; a member who signed in with Bilt sees their own lease. */
        demo_account: m.demo,
        open_carts: (await openPods(m, at)).length,
        saved: {
          month: at.toLocaleDateString("en-US", { month: "short", timeZone: "America/New_York" }),
          cents: month.reduce((n, e) => n + e.saved_cents, 0),
          carts: month.length,
        },
        categories: CATEGORIES,
        buy_again: BUY_AGAIN.flatMap((id) => cat.get(id) ?? []).map(publicProduct),
        cart: {
          count: c.count,
          subtotal_cents: c.alone.subtotal_cents,
          qty: Object.fromEntries(c.lines.map((l) => [l.product_id, l.qty])),
        },
      };
    },
    async search(q: string, category?: string) {
      const all = [...(await catalog()).values()].filter((p) => !category || p.category === category);
      return { products: searchCatalog(all, q.slice(0, 80), category ? 60 : 24).map(publicProduct) };
    },
    cart: async (user_id: string) => (await member(user_id), cart(user_id)),
    addItem: (u: string, id: string, qty: number) =>
      changeLine(u, id, (old) => ({ qty: (old?.qty ?? 0) + qty, state: "active" })),
    setItem: (u: string, id: string, qty: number) => changeLine(u, id, () => ({ qty, state: "active" })),
    /** Accepts everything an agent added. */
    async keepAll(user_id: string) {
      const lines = (await store.listCart(user_id)).filter((l) => l.state === "review");
      await Promise.all(lines.map((l) => store.putCartLine(user_id, { ...l, state: "active" })));
      return cart(user_id);
    },
    matches,
    async makeWhole(user_id: string, pod_id: string, token?: string) {
      const m = await member(user_id);
      const pod = await store.getPod(m.building_hash, pod_id);
      if (!pod || pod.kind !== "shared") throw new ApiError(404, "not_found", "We couldn't find that cart.");
      return pay(m, pod, token);
    },
    async schedule(user_id: string, window_id: string, token?: string) {
      const [m, at, c] = await Promise.all([member(user_id), now(), cart(user_id)]);
      const w = upcomingWindows(at).find((x) => x.id === window_id);
      if (!w) throw new ApiError(400, "bad_window", "That time is no longer available. Pick another.");
      if (!c.lines.length) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
      return pay(m, await openPod(m, w, at), token);
    },
    async checkoutAlone(user_id: string, token?: string) {
      const [m, at, c] = await Promise.all([member(user_id), now(), cart(user_id)]);
      if (!c.lines.length) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
      const soon = new Date(at.getTime() + 10 * 60_000).toISOString();
      const pod: Pod = {
        pod_id: newId("solo"),
        building_hash: m.building_hash,
        building_name: m.building_name,
        store: STORE,
        label: "Just your order",
        window_label: "As soon as possible",
        slot: "evening",
        window_start: soon,
        window_end: soon,
        closes_at: soon,
        created_at: at.toISOString(),
        total_cents: 0,
        minimum_cents: 0,
        free_delivery_at_cents: null,
        status: "OPEN",
        kind: "alone",
        demo: m.demo,
      };
      await store.createPod(pod);
      await scheduleClose(pod);
      return pay(m, pod, token);
    },
    async prompt(user_id: string, text: string) {
      await member(user_id);
      const hour = new Date().toISOString().slice(0, 13);
      if (
        !(await store.takeQuota(`prompt#${user_id}#${hour}`, PROMPTS_PER_HOUR)) ||
        !(await store.takeQuota(`prompt#${hour.slice(0, 10)}`, PROMPTS_PER_DAY))
      )
        throw new ApiError(
          429,
          "too_many",
          "That's a lot of requests. Try again in a while, or search for items.",
          true,
        );
      const job: PromptJob = {
        prompt_id: newId("prm"),
        user_id,
        text,
        stage: "queued",
        added: [],
        already: [],
        missing: [],
        note: null,
      };
      await store.putPrompt(job);
      if (a.prompts) await a.prompts.send({ user_id, prompt_id: job.prompt_id });
      else await startPrompt?.(job);
      return serializeOwnPrompt(job, user_id);
    },
    async promptStatus(user_id: string, prompt_id: string) {
      const j = await store.getPrompt(user_id, prompt_id);
      if (!j) throw new ApiError(404, "not_found", "We couldn't find that request.");
      return serializeOwnPrompt(j, user_id);
    },
    /** Prices the cart at a real store in a live browser. Takes about half a minute. */
    async checkPrice(user_id: string) {
      await member(user_id);
      const last = await store.getPriceCheck(user_id);
      if (last && checking(last)) {
        if ((await this.priceCheck(user_id)).check) return serializeOwnPriceCheck(last, user_id);
        throw new ApiError(409, "still_checking", "Still checking your earlier cart. Try again in a minute.", true);
      }
      const lines = (await cartLines(user_id)).slice(0, 6);
      if (!lines.length) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
      const hour = new Date().toISOString().slice(0, 13);
      if (
        !(await store.takeQuota(`check#${user_id}#${hour}`, CHECKS_PER_HOUR)) ||
        !(await store.takeQuota(`check#${hour.slice(0, 10)}`, CHECKS_PER_DAY))
      )
        throw new ApiError(429, "too_many", "That's enough price checks for now. Try again later.", true);
      const job: PriceCheck = {
        check_id: newId("chk"),
        user_id,
        zip: ZIP,
        started_at: new Date().toISOString(),
        stage: "queued",
        looking_for: null,
        watch_url: null,
        replay_url: null,
        items: lines.map(({ product_id, name, size, qty, unit_price_cents }) => ({
          product_id,
          name,
          size,
          qty,
          pod_price_cents: unit_price_cents,
          found: null,
        })),
        store_name: null,
        source_url: null,
        fetched_at: null,
        items_cents: 0,
        delivery_cents: null,
        minimum_cents: null,
        total_cents: null,
        note: null,
        demo: false,
      };
      await store.putPriceCheck(job);
      if (a.checks) await a.checks.send({ user_id, check_id: job.check_id });
      else await startCheck?.(job);
      return serializeOwnPriceCheck(job, user_id);
    },
    /** The latest check, if it was for what's in the cart now. */
    async priceCheck(user_id: string) {
      const [j, lines] = await Promise.all([store.getPriceCheck(user_id), cartLines(user_id)]);
      const key = (xs: { product_id: string; qty: number }[]) =>
        xs
          .map((x) => `${x.product_id}:${x.qty}`)
          .sort()
          .join();
      const current = j && key(j.items) === key(lines.slice(0, 6)) && (checking(j) || OVER.has(j.stage));
      return { check: current ? serializeOwnPriceCheck(j, user_id) : null };
    },
    /** Totals only, for the live socket. Null if it isn't in the member's building. */
    async publicPod(user_id: string, pod_id: string) {
      const pod = await store.getPod((await member(user_id)).building_hash, pod_id);
      return pod?.kind === "shared" || (pod && (await store.getShare(pod_id, user_id))) ? serializePod(pod) : null;
    },
    order,
    async myPods(user_id: string) {
      const m = await member(user_id);
      const pods = await store.listPods(m.building_hash);
      const mine = await Promise.all(
        pods.map(async (p) =>
          ((s) =>
            s && ACTIVE.includes(s.state) ? { pod: serializePod(p), share: serializeOwnShare(s, user_id) } : null)(
            await store.getShare(p.pod_id, user_id),
          ),
        ),
      );
      return { pods: mine.filter((x) => x !== null).sort((a, b) => a.pod.closes_at.localeCompare(b.pod.closes_at)) };
    },
    async savings(user_id: string) {
      const [m, ledger, at] = await Promise.all([member(user_id), store.listLedger(user_id), now()]);
      const ym = at.toISOString().slice(0, 7);
      const month = ledger.filter((e) => e.at.startsWith(ym));
      const sum = (
        k: "saved_cents" | "small_order_skipped_cents" | "delivery_skipped_cents" | "offers_cents",
        xs = month,
      ) => xs.reduce((n, e) => n + e[k], 0);
      const monthName = at.toLocaleDateString("en-US", { month: "short", timeZone: "America/New_York" });
      const today = Number(at.toLocaleDateString("en-US", { day: "numeric", timeZone: "America/New_York" }));
      const dayOf = (iso: string) =>
        Number(new Date(iso).toLocaleDateString("en-US", { day: "numeric", timeZone: "America/New_York" }));
      const stats = await store.getBuildingStats(m.building_hash, ym);
      return {
        month: at.toLocaleDateString("en-US", { month: "long", timeZone: "America/New_York" }),
        saved_cents: sum("saved_cents"),
        pending_cents: sum(
          "saved_cents",
          month.filter((e) => e.status === "pending"),
        ),
        carts: month.length,
        per_cart_cents: month.length ? Math.round(sum("saved_cents") / month.length) : 0,
        weeks: [1, 8, 15, 22, 29]
          .filter((d) => d < 29 || today >= 29)
          .map((d) => ({
            label: `${monthName} ${d}`,
            current: today >= d && today < d + 7,
            cents: sum(
              "saved_cents",
              month.filter((e) => dayOf(e.at) >= d && dayOf(e.at) < d + 7),
            ),
          })),
        small_order_skipped_cents: sum("small_order_skipped_cents"),
        delivery_skipped_cents: sum("delivery_skipped_cents"),
        offers_cents: sum("offers_cents"),
        building: stats && {
          name: m.building_name,
          saved_cents: stats.saved_cents,
          carts: stats.carts,
          demo: stats.demo,
        },
        recent: ledger
          .slice(0, 6)
          .map((e) => ({ label: e.label, at: e.at, saved_cents: e.saved_cents, status: e.status })),
      };
    },
  };
}
export type Service = ReturnType<typeof createService>;
