import {
  isBiltPayment,
  paymentReceivedEmail,
  paymentsFor,
  ConflictError,
  type Adapters,
  type HoldResult,
  type PodCloser,
  type PaymentStatus,
} from "../../packages/adapters/src/index.ts";
import {
  DEMO_USER_ID,
  BRANDS,
  DEFAULT_FEES,
  STORE,
  brandLine,
  brandPage,
  shelf,
  matchPods,
  pointsEstimate,
  quoteAlone,
  quoteShare,
  quoteTax,
  taxClassOf,
  taxRateForZip,
  sameWindow,
  searchCatalog,
  serializeOwnVisit,
  serializeOwnPrompt,
  serializeOwnShare,
  serializePod,
  subtotalCents,
  pickableTimes,
  pickedWindow,
  deliveryTime,
  applyRate,
  brandTaxClass,
  startId,
  nextWindow,
  NEXT_WINDOW,
  joinLeadMs,
  type BrandId,
  type BrandVisit,
  type CartLine,
  type DeliveryWindow,
  type Member,
  type Pod,
  type Product,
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
const VISITS_PER_HOUR = 30;
const VISITS_PER_DAY = 120;
/** How long a first look at a brand is shared before its prices are read again. */
const SHELF_MS = 6 * 60 * 60_000;
/** A worker that died can't say so. After this long, stop telling the member to wait. */
const GIVE_UP_MS = 3 * 60_000;
/** The AI shopper never spends more than this on one request without asking. */
export const AUTO_LIMIT_CENTS = 150_00;
const gaveUp = <J extends { stage: string; started_at: string; note: string | null }>(j: J): J =>
  j.stage !== "done" && j.stage !== "failed" && Date.now() - Date.parse(j.started_at) > GIVE_UP_MS
    ? { ...j, stage: "failed", note: "That took too long. Try again." }
    : j;
/** Same placeholder as the billing address, until the lease address is available. */
const ZIP = "10001";
const RETRY_MS = 15 * 60_000;
const MAX_SAVING =
  DEFAULT_FEES.small_order_fee_cents + DEFAULT_FEES.delivery_fee_cents - DEFAULT_FEES.free_delivery_share_fee_cents;
const keyOf = (p: Pod) => ({ building_hash: p.building_hash, pod_id: p.pod_id });
const dollars = (cents: number) =>
  `$${Math.trunc(cents / 100)}${cents % 100 ? `.${String(cents % 100).padStart(2, "0")}` : ""}`;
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

/** A card token from Whop's form, or "bilt" to pay on Bilt's page. */
export interface HowToPay {
  /** "balance" is set only by this server, once Bilt says its test checkout was paid. */
  method?: "card" | "bilt" | "saved" | "balance";
  token?: string;
  /** The member agreed to keep this card for next time, and for the AI shopper. */
  save_card?: boolean;
  receipt_email?: string;
}

/** What an "Add to Bilt balance" payment is for. A brand's bag has none: that one stays a preview without an order. */
export type BalanceFor = { pod_id: string } | { window: string } | { alone: true };
interface Balance {
  user_id: string;
  payment_id: string;
  amount_cents: number;
  items: string[];
  target?: BalanceFor;
  joining?: Promise<string>;
}

export function createService(
  a: Adapters,
  closer: PodCloser | null = a.closer,
  startPrompt?: (j: PromptJob) => void | Promise<void>,
  startVisit?: (j: BrandVisit) => void | Promise<void>,
) {
  const { store, whop } = a;
  /**
   * Simulated payments are only for local data. Real ones need refunds to work, and the AWS workflow that does them
   * doesn't have Bilt's keys yet, so Bilt is only offered when carts close inside this server.
   */
  const biltOffered = a.biltPay.mode === "live" ? !a.closer : a.cfg.DATA_MODE === "mock";
  /** Members who are at Bilt's test checkout for "Add to Bilt balance". Only kept in memory. */
  const previews = new Map<string, Balance>();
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
  /** The sales tax rate where this member's groceries are delivered. */
  const rateFor = (m: Member | null) => taxRateForZip(m?.zip ?? a.cfg.POD_DEFAULT_ZIP);
  /** `rate` is for pricing only: it holds the member's ZIP, which never leaves the server. */
  async function pricedCart(user_id: string) {
    const [raw, brand_lines, m] = await Promise.all([
      cartLines(user_id),
      brandLines(user_id),
      store.getMember(user_id),
    ]);
    const lines = raw.map((l) => ({ ...l, taxable: taxClassOf(l) === "taxable" }));
    const rate = rateFor(m);
    const base = quoteAlone(subtotalCents(lines));
    const t = quoteTax(lines, base.fees_cents, rate);
    return {
      store: "Gopuff",
      /** Groceries only. Brand items have their own bag and are bought on the brand's site. */
      count: lines.reduce((n, l) => n + l.qty, 0),
      /** Groceries only, like `lines` and `alone`: brand items never hold up or join a grocery order. */
      needs_review: lines.some((l) => l.state === "review"),
      lines,
      /** Ordering alone, with this member's sales tax. */
      alone: { ...base, tax_cents: t.tax_cents, total_cents: base.total_cents + t.tax_cents },
      tax: { rate: rate.label, taxable_items_cents: t.taxable_items_cents },
      rate,
      brand_lines,
      brands_cents: subtotalCents(brand_lines),
      bags: BRANDS.flatMap((b) => {
        const mine = brand_lines.filter((l) => l.store === b.id);
        if (!mine.length) return [];
        const subtotal_cents = subtotalCents(mine);
        const taxed = mine.filter((l) => brandTaxClass(b.category === "Fashion", l.unit_price_cents) === "taxable");
        const tax_cents = applyRate(subtotalCents(taxed), rate.rate);
        return {
          store: b.id,
          subtotal_cents,
          tax_cents,
          total_cents: subtotal_cents + tax_cents,
          /** A size or color to choose, or something an agent added, comes first. */
          ready: mine.every((l) => l.option && l.state === "active"),
        };
      }),
    };
  }
  async function cart(user_id: string) {
    const { rate: _, ...c } = await pricedCart(user_id);
    return c;
  }
  /** Items from brands' sites, at the price their page showed. */
  async function brandLines(user_id: string) {
    return (await store.listCart(user_id)).flatMap((l) =>
      l.brand
        ? [
            {
              product_id: l.product_id,
              store: l.brand.store,
              store_name: BRANDS.find((b) => b.id === l.brand!.store)!.name,
              name: l.brand.name,
              choice: BRANDS.find((b) => b.id === l.brand!.store)!.choice,
              option: l.brand.option?.label ?? null,
              options: l.brand.option ? [] : l.brand.options.filter((o) => o.in_stock),
              image_url: l.brand.image_url,
              source_url: l.brand.source_url,
              fetched_at: l.brand.fetched_at,
              qty: l.qty,
              unit_price_cents: l.unit_price_cents,
              line_cents: l.qty * l.unit_price_cents,
              state: l.state,
            },
          ]
        : [],
    );
  }
  const isBrand = (product_id: string) => product_id.includes("~");
  async function changeBrandLine(user_id: string, product_id: string, qty: number) {
    const old = (await store.listCart(user_id)).find((l) => l.product_id === product_id);
    if (!old?.brand) throw new ApiError(404, "unknown_product", "That item isn't in your cart.");
    if (qty <= 0) await store.deleteCartLine(user_id, product_id);
    // Without a size or color it can't be confirmed yet.
    else await store.putCartLine(user_id, { ...old, qty, state: old.brand.option ? "active" : old.state });
    return cart(user_id);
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

  const secondsLeft = (p: Pod, at: Date) => Math.max(0, Math.round((Date.parse(p.closes_at) - at.getTime()) / 1000));
  /** Carts started for the next delivery are numbered, so two neighbors starting one at once share it. */
  const nextPrefix = (hash: string) => `pod_${hash.slice(-12)}_next`;
  const isNext = (p: Pod) => p.pod_id.startsWith(nextPrefix(p.building_hash));
  const joinable = (p: Pod, at: Date) => Date.parse(p.closes_at) - at.getTime() >= joinLeadMs(p);
  const openPods = async (m: Member, at: Date) =>
    (await store.listPods(m.building_hash)).filter(
      (p) => p.kind === "shared" && p.status === "OPEN" && Date.parse(p.closes_at) > at.getTime(),
    );

  type Placed = Awaited<ReturnType<typeof pay>>;
  type CartView = Awaited<ReturnType<typeof pricedCart>>;
  /**
   * A share's price with the member's own sales tax added: tax on their taxable items, and on their fee in the
   * same proportion. Savings include the tax they skip on the fees they no longer pay.
   */
  function quoteShareTaxed(c: CartView, pod: { total_cents: number; free_delivery_at_cents: number | null }) {
    const q = quoteShare(c.alone.subtotal_cents, pod);
    const t = quoteTax(c.lines, q.fee_cents, c.rate);
    const aloneFeeTax = quoteTax(c.lines, c.alone.fees_cents, c.rate).fees_tax_cents;
    return {
      ...q,
      tax_cents: t.tax_cents,
      pay_cents: q.pay_cents + t.tax_cents,
      saved_cents: q.saved_cents + aloneFeeTax - t.fees_tax_cents,
    };
  }
  /**
   * What "Add to this cart" would cost: the member's cart now plus the items already in their share, priced as one
   * share of the cart without their old part. Matches what pay() charges once those items are back in the cart.
   */
  async function addQuote(c: CartView, s: Share, pod: Pod) {
    const cat = await catalog();
    const qty = new Map<string, number>();
    for (const l of [...c.lines, ...s.lines]) qty.set(l.product_id, Math.min(50, (qty.get(l.product_id) ?? 0) + l.qty));
    const lines = [...qty].flatMap(([product_id, n]) => {
      const p = cat.get(product_id);
      return p ? [{ product_id, category: p.category, qty: n, unit_price_cents: p.price_cents }] : [];
    });
    const base = quoteAlone(subtotalCents(lines));
    const view = { ...c, lines, alone: { ...c.alone, ...base } } as unknown as CartView;
    return quoteShareTaxed(view, {
      total_cents: Math.max(0, pod.total_cents - s.subtotal_cents),
      free_delivery_at_cents: pod.free_delivery_at_cents,
    });
  }
  async function matches(user_id: string) {
    const [m, c, at] = await Promise.all([member(user_id), pricedCart(user_id), now()]);
    const subtotal = c.alone.subtotal_cents;
    if (!subtotal) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
    const pods = await openPods(m, at);
    const mine = new Set<string>();
    /** The member's own share in each cart they're already in, so those carts can show as "Your cart". */
    const paid = new Map<string, Share>();
    await Promise.all(
      pods.map(async (p) => {
        const s = await store.getShare(p.pod_id, user_id);
        if (s && s.state !== "OPEN" && s.state !== "RETRY" && s.state !== "DROPPED" && s.state !== "RELEASED") {
          mine.add(p.pod_id);
          paid.set(p.pod_id, s);
        }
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
      const q = quoteShareTaxed(c, p);
      return {
        ...serializePod(p),
        closes_in_s: secondsLeft(p, at),
        building: p.building_name,
        from_neighbors_cents: p.total_cents,
        you_add_cents: subtotal,
        cart_total_after_cents: q.cart_total_after_cents,
        needed_after_cents: Math.max(0, p.minimum_cents - q.cart_total_after_cents),
        you_pay_cents: q.pay_cents,
        you_tax_cents: q.tax_cents,
        saved_cents: q.saved_cents,
        free_delivery: q.free_delivery,
      };
    };
    // One cart fills at a time: while a neighbor's is open to join, it's offered above instead of starting another.
    const starting = pods.some((p) => isNext(p) && joinable(p, at)) ? [] : [nextWindow(at, a.cfg.CART_WINDOW_MINUTES)];
    const fresh = quoteShareTaxed(c, { total_cents: 0, free_delivery_at_cents: FREE_DELIVERY_CENTS });
    const choice = (w: DeliveryWindow) => ({ id: w.id, label: w.label, you_pay_cents: fresh.pay_cents });
    const browse = pods
      .filter((p) => !mine.has(p.pod_id) && p.store === STORE && joinable(p, at))
      .sort((x, y) => Date.parse(x.closes_at) - Date.parse(y.closes_at))
      .map((p) => ({ ...option(p), starts: startId(p), delivery: deliveryTime(p) }));
    // Carts this member is already in: shown again, and one held on a card can take new items (see addToMine).
    const yours = await Promise.all(
      pods
        .filter((p) => mine.has(p.pod_id) && p.kind === "shared")
        .sort((x, y) => Date.parse(x.closes_at) - Date.parse(y.closes_at))
        .map(async (p) => {
          const s = paid.get(p.pod_id)!;
          // A card hold can be swapped for a bigger one; a Bilt payment is already charged and can't grow.
          const addable = s.state === "HELD" && !!s.payment_id && !isBiltPayment(s.payment_id) && joinable(p, at);
          const q = addable ? await addQuote(c, s, p) : null;
          return {
            ...serializePod(p),
            closes_in_s: secondsLeft(p, at),
            delivery: deliveryTime(p),
            your_share_cents: s.pay_cents,
            paid_with: isBiltPayment(s.payment_id) ? ("bilt" as const) : ("card" as const),
            /** Null when new items can't join this cart. Otherwise the new total for the old and new items together. */
            add: q && {
              pay_cents: q.pay_cents,
              more_cents: q.pay_cents - s.pay_cents,
              tax_cents: q.tax_cents,
              saved_cents: q.saved_cents,
            },
          };
        }),
    );
    return {
      cart_subtotal_cents: subtotal,
      cart_count: c.count,
      alone: c.alone,
      /** Building carts the member already joined or started. Totals and their own share only. */
      yours,
      best_match: best && option(best.pod),
      open_carts: alternatives.map((x) => option(x.pod)),
      /** Every open cart in the building, soonest first, and the times to start one when none of them suit. */
      browse: { carts: browse, days: pickableTimes(at), you_pay_cents: fresh.pay_cents, saved_up_to_cents: MAX_SAVING },
      new_cart: {
        choices: starting.map(choice),
        open_minutes: a.cfg.CART_WINDOW_MINUTES,
        closes_when_full: a.cfg.CART_CLOSE_AFTER_MINIMUM_SECONDS > 0,
        saved_up_to_cents: MAX_SAVING,
      },
    };
  }

  /** Demo setting: a cart started for the next delivery closes seconds after it reaches the minimum. */
  async function closeOnceFull(pod: Pod) {
    const ms = a.cfg.CART_CLOSE_AFTER_MINIMUM_SECONDS * 1000;
    if (!ms || !closer || !isNext(pod) || pod.total_cents < pod.minimum_cents) return;
    if (!(await store.closeSooner(pod, new Date((await now()).getTime() + ms)))) return;
    // Too soon for an AWS schedule, so this server starts the close. The schedule set when it opened is the backup.
    setTimeout(
      () =>
        void closer
          .closeNow({ ...keyOf(pod), force: false })
          .catch((e) => console.error("close failed", pod.pod_id, e)),
      ms + 1_000,
    );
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
        // Also counts the sales tax they skipped on fees, so the parts still add up to what they saved.
        delivery_skipped_cents: s.saved_cents - alone.small_order_fee_cents,
        offers_cents: 0,
        saved_cents: s.saved_cents,
        status: "pending",
        demo: s.demo,
      });
    await Promise.all(s.lines.map((l) => store.deleteCartLine(s.user_id, l.product_id)));
    // The hold already went through, so a problem here must not look like a failed payment. The window still ends.
    if (pod) await closeOnceFull(pod).catch((e) => console.error("early close failed", s.pod_id, e));
    // The member hears straight away: a Bilt receipt, or a note that their card is held. Runs once per payment.
    await sendPaymentEmail(s, payment_id, pod);
    // An order on its own has nobody to wait for. If this fails, the pod's schedule still closes it.
    if (pod?.kind === "alone")
      await closer?.closeNow({ ...keyOf(pod), force: true }).catch((e) => console.error("close failed", s.pod_id, e));
  }

  /** A failed email is logged; it never undoes the payment. */
  async function sendPaymentEmail(s: Share, payment_id: string, pod: Pod | null) {
    try {
      const m = await store.getMember(s.user_id);
      const to = s.receipt_email ?? m?.email ?? (s.user_id === DEMO_USER_ID ? a.cfg.EMAIL_TO_OVERRIDE : undefined);
      if (!m || !to) return console.log(`Payment email not sent: no email for ${s.share_id}`);
      const sent = a.mailer.send(
        paymentReceivedEmail({
          to,
          name: m.name,
          window: pod?.window_label ?? "",
          items: s.lines,
          subtotal_cents: s.subtotal_cents,
          fee_cents: s.fee_cents,
          tax_cents: s.tax_cents ?? 0,
          paid_cents: s.pay_cents,
          payment_ref: payment_id.replace(/^(mock_)?bilt_/, ""),
          shared: pod?.kind !== "alone",
          brand: BRANDS.find((b) => b.id === pod?.store)?.name ?? null,
          method: isBiltPayment(payment_id) ? "bilt" : "card",
        }),
      );
      // A slow mail server must not keep the member waiting on the payment screen.
      const slow = new Promise<never>((_, no) => setTimeout(() => no(new Error("timed out")), 6_000).unref());
      await Promise.race([sent, slow]);
    } catch (e) {
      console.error("payment email failed", s.share_id, e instanceof Error ? e.message : e);
    }
  }

  const failShare = async (s: Share) =>
    store.setShareState(s, ["OPEN"], "RETRY", {
      // Past the deadline the window is already running, and another decline must not extend it.
      retry_until: s.retry_until ?? new Date((await now()).getTime() + RETRY_MS).toISOString(),
    });

  /** Moves an OPEN share to match what Whop says. Safe to call repeatedly. */
  async function settle(s: Share, payment_id: string, status: PaymentStatus) {
    // Cards are held and Bilt payments are already paid. Either way the member is now in.
    if (status === "authorized" || (status === "paid" && isBiltPayment(payment_id))) await confirmHold(s, payment_id);
    else if (status === "failed" || status === "voided") await failShare(s);
    else if (status === "paid") {
      console.error("payment was charged instead of held", s.share_id);
      await store.setShareState(s, ["OPEN"], "RELEASE_DUE");
    }
  }
  async function refresh(s: Share): Promise<PaymentStatus | null> {
    // A Bilt page stays open after the member backs out, so they may still have finished paying there.
    const reopened = s.state === "RETRY" && isBiltPayment(s.payment_id);
    if ((s.state !== "OPEN" && !reopened) || !s.payment_id) return null;
    const status = await paymentsFor(a, s.payment_id).getStatus(s.payment_id);
    if (reopened && status !== "paid") return status;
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
    if (!s) return;
    if (isBiltPayment(s.payment_id)) return leaveBilt(s);
    if (s.state !== "OPEN") return;
    const status = await refresh(s);
    const abandoned =
      status === "requires_action" || (status === null && (await now()).getTime() - Date.parse(s.joined_at) > 60_000);
    if (abandoned) await failShare(s);
    else if (status === null || status === "pending")
      throw new ApiError(409, "payment_pending", "We're still checking your payment. Give it a few seconds.", true);
  }

  /** Counts a Bilt payment if it was finished. Otherwise lets go of it; the workflow refunds it if it's ever paid. */
  async function leaveBilt(s: Share) {
    if (s.state !== "OPEN" && s.state !== "RETRY") return;
    // If Bilt can't be reached, the member can still pay by card.
    const status = await refresh(s).catch((e) => console.error("Bilt status failed", s.share_id, e?.message));
    if (status === "paid") return;
    const stray_payments = [...(s.stray_payments ?? []), s.payment_id!];
    await store.setShareState(s, ["OPEN", "RETRY"], "DROPPED", { stray_payments }).catch((e) => {
      if (!(e instanceof ConflictError)) throw e;
    });
  }
  /** A Bilt page left open for another cart must not become a second order when this one is paid. */
  async function leaveOtherBilt(m: Member, pod_id: string) {
    const others = (await store.listPods(m.building_hash)).filter(
      (p) => p.pod_id !== pod_id && (p.status === "OPEN" || p.status === "LOCKED"),
    );
    for (const s of await Promise.all(others.map((p) => store.getShare(p.pod_id, m.user_id))))
      if (s && isBiltPayment(s.payment_id)) await leaveBilt(s);
  }

  const brandOf = (p: Pod) => {
    const b = BRANDS.find((x) => x.id === p.store);
    return b ? { id: b.id, name: b.name } : null;
  };

  async function pay(m: Member, pod: Pod, how: HowToPay = {}) {
    const bilt = how.method === "bilt";
    if (bilt && !biltOffered) throw new ApiError(400, "not_available", "Pay with Bilt isn't available yet.");
    await leaveOtherBilt(m, pod.pod_id);
    const c = await pricedCart(m.user_id);
    const shop = brandOf(pod);
    const bag = shop && c.bags.find((b) => b.store === shop.id);
    if (shop ? !bag : !c.lines.length)
      throw new ApiError(400, "empty_cart", `Add something to your ${shop ? `${shop.name} bag` : "cart"} first.`);
    if (bag ? !bag.ready : c.needs_review)
      throw new ApiError(
        409,
        "review_needed",
        bag
          ? "Check each item, and choose its size or color, first."
          : "Review the items that were added for you first.",
      );
    if (how.method === "saved" && !m.saved_card)
      throw new ApiError(409, "no_card", "You don't have a saved card yet. Add a card to pay.");
    const at = await now();
    let grace: string | null = null;
    if (pod.status !== "OPEN" || Date.parse(pod.closes_at) <= at.getTime()) {
      const mine = await store.getShare(pod.pod_id, m.user_id);
      const inWindow = mine?.retry_until && Date.parse(mine.retry_until) > at.getTime() ? mine.retry_until : null;
      if (!inWindow || !["OPEN", "LOCKED"].includes(pod.status))
        throw new ApiError(409, "cart_closed", "That cart just closed. Pick another one.", true);
      grace = inWindow;
    }
    const subtotal = bag ? bag.subtotal_cents : c.alone.subtotal_cents;
    const q = bag
      ? { fee_cents: 0, tax_cents: bag.tax_cents, pay_cents: bag.total_cents, saved_cents: 0 }
      : pod.kind === "alone"
        ? {
            fee_cents: c.alone.fees_cents,
            tax_cents: c.alone.tax_cents,
            pay_cents: c.alone.total_cents,
            saved_cents: 0,
          }
        : quoteShareTaxed(c, pod);
    await clearUnsettled(m.user_id, pod.pod_id);
    const prior = await store.getShare(pod.pod_id, m.user_id);
    const strays = prior?.stray_payments ?? [];
    const share: Share = {
      share_id: newId("shr"),
      pod_id: pod.pod_id,
      building_hash: pod.building_hash,
      user_id: m.user_id,
      lines: shop
        ? (await store.listCart(m.user_id)).flatMap(({ product_id, qty, unit_price_cents, brand }) =>
            brand?.store === shop.id
              ? { product_id, name: `${brand.name}, ${brand.option?.label}`, qty, unit_price_cents, brand }
              : [],
          )
        : c.lines.map(({ product_id, name, qty, unit_price_cents, taxable }) => ({
            product_id,
            name,
            qty,
            unit_price_cents,
            taxable,
          })),
      subtotal_cents: subtotal,
      fee_cents: q.fee_cents,
      tax_cents: q.tax_cents,
      tax_rate: c.rate.rate,
      pay_cents: q.pay_cents,
      saved_cents: q.saved_cents,
      state: "OPEN",
      payment_id: null,
      ...(strays.length && { stray_payments: strays }),
      ...(how.receipt_email && { receipt_email: how.receipt_email }),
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
      hold = bilt
        ? await a.biltPay.createPayment(share, pod.kind)
        : how.method === "balance"
          ? // Bilt's staging page already took the test payment. From here it's simulated, so the AWS workflow, which
            // has no Bilt keys, can close, charge and return it like any other share. No real money either way.
            {
              payment_id: `mock_bilt_${share.share_id}`,
              status: "paid" as const,
              client_secret: null,
              amount_cents: share.pay_cents,
            }
          : await whop.createHold({
              share_id: share.share_id,
              pod_id: pod.pod_id,
              amount_cents: share.pay_cents,
              idempotency_key: `hold_${share.share_id}`,
              ...(how.token && { confirmation_token: how.token }),
              ...(how.method === "saved" &&
                m.saved_card && {
                  saved: { member_id: m.saved_card.member_id, payment_method_id: m.saved_card.payment_method_id },
                }),
            });
    } catch (e) {
      console.error("hold failed", share.share_id, e instanceof Error ? e.message : e);
      await failShare(share);
      throw new ApiError(
        409,
        "payment_failed",
        bilt
          ? "We couldn't reach Bilt. Try again, or pay by card."
          : "We couldn't place a hold on your card. Please try again.",
        true,
      );
    }
    try {
      await store.setShareState(share, ["OPEN"], "OPEN", { payment_id: hold.payment_id });
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      // The cart closed while Whop was answering. Hand the hold to the workflow to release.
      await store.setShareState(share, ["DROPPED"], "RELEASE_DUE", { payment_id: hold.payment_id });
      throw new ApiError(409, "cart_closed", "That cart just closed. Any payment will be returned.", true);
    }
    if (hold.amount_cents !== null && hold.amount_cents !== share.pay_cents) {
      console.error("hold amount mismatch", share.share_id, hold.amount_cents, share.pay_cents);
      await store.setShareState(share, ["OPEN"], "RELEASE_DUE");
      throw new ApiError(409, "amount_mismatch", "The hold didn't match your total, so we're releasing it.");
    }
    let status = hold.status;
    for (let i = 0; status === "pending" && i < 8; i++) {
      await new Promise((r) => setTimeout(r, 750));
      status = await paymentsFor(a, hold.payment_id).getStatus(hold.payment_id);
    }
    await settle(share, hold.payment_id, status);
    if (how.save_card && status === "authorized") await keepCard(m.user_id, hold.payment_id);
    return {
      ...(await order(m.user_id, pod.pod_id)),
      // Set only when the member's bank wants one more step from them.
      action_secret: status === "requires_action" ? hold.client_secret : null,
    };
  }

  /** The payment already went through, so not being able to keep the card is only logged. */
  async function keepCard(user_id: string, payment_id: string) {
    try {
      const saved_card = await whop.savedCard(payment_id);
      const m = saved_card && (await store.getMember(user_id));
      if (m) await store.putMember({ ...m, saved_card });
    } catch (e) {
      console.error("card not saved", payment_id, e instanceof Error ? e.message : e);
    }
  }

  async function order(user_id: string, pod_id: string) {
    const m = await member(user_id);
    const before = await store.getShare(pod_id, user_id);
    if (before) await refresh(before);
    const [pod, share] = await Promise.all([store.getPod(m.building_hash, pod_id), store.getShare(pod_id, user_id)]);
    if (!pod || !share) throw new ApiError(404, "not_found", "We couldn't find that order.");
    // Whop's webhook can confirm a hold on another server first, so the demo's early close is checked here too.
    if (share.state === "HELD" && pod.status === "OPEN")
      await closeOnceFull(pod).catch((e) => console.error("early close failed", pod_id, e));
    return {
      pod: serializePod(pod),
      closes_in_s: secondsLeft(pod, await now()),
      kind: pod.kind,
      /** Set when this is a bag from a brand, not groceries. */
      brand: brandOf(pod),
      share: serializeOwnShare(share, user_id),
      dropoff: m.dropoff,
      // The seeded card is sample data, so never show it next to a real hold.
      card: whop.mode === "mock" && !isBiltPayment(share.payment_id) ? m.card : null,
      bilt_points_estimate: pointsEstimate(share.pay_cents),
    };
  }

  /** Without a schedule the pod would never close, so a failure here stops the order before any hold. */
  const scheduleClose = async (p: Pod) =>
    closer?.schedule(keyOf(p), new Date(Date.parse(p.closes_at) - (await store.getClockOffset())));

  async function openPod(m: Member, w: DeliveryWindow, at: Date): Promise<Pod> {
    const next = w.id === NEXT_WINDOW;
    const all = await store.listPods(m.building_hash);
    const taken = (await openPods(m, at)).find((p) =>
      p.store !== STORE ? false : next ? isNext(p) && joinable(p, at) : !isNext(p) && sameWindow(p, w),
    );
    if (taken) return taken;
    // The ID comes from the window, so two neighbors opening it at once land in the same cart.
    const pod: Pod = {
      pod_id: next
        ? `${nextPrefix(m.building_hash)}${all.filter(isNext).length + 1}`
        : `pod_${m.building_hash.slice(-12)}_${w.id.replace(/\D/g, "")}`,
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

  async function makeWhole(user_id: string, pod_id: string, how?: HowToPay) {
    const m = await member(user_id);
    const pod = await store.getPod(m.building_hash, pod_id);
    if (!pod || pod.kind !== "shared") throw new ApiError(404, "not_found", "We couldn't find that cart.");
    return pay(m, pod, how);
  }
  async function schedule(user_id: string, window_id: string, how?: HowToPay) {
    const [m, at, c] = await Promise.all([member(user_id), now(), cart(user_id)]);
    const w = window_id === NEXT_WINDOW ? nextWindow(at, a.cfg.CART_WINDOW_MINUTES) : pickedWindow(at, window_id);
    if (!w) throw new ApiError(400, "bad_window", "That time is no longer available. Pick another.");
    if (!c.lines.length) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
    return pay(m, await openPod(m, w, at), how);
  }
  /** An order of one: the member's groceries at the store's own fees, or their bag from one brand. */
  async function checkoutAlone(user_id: string, how?: HowToPay, shop?: BrandId) {
    const [m, at, c] = await Promise.all([member(user_id), now(), cart(user_id)]);
    if (shop ? !c.bags.some((b) => b.store === shop) : !c.lines.length)
      throw new ApiError(400, "empty_cart", "Add something to your cart first.");
    const soon = new Date(at.getTime() + 10 * 60_000).toISOString();
    const pod: Pod = {
      pod_id: newId(shop ? "bag" : "solo"),
      building_hash: m.building_hash,
      building_name: m.building_name,
      store: shop ?? STORE,
      label: shop ? `${BRANDS.find((b) => b.id === shop)!.name} order` : "Just your order",
      window_label: shop ? "Ships separately" : "As soon as possible",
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
    return pay(m, pod, how);
  }
  /** Puts an order paid at Bilt's test checkout where the member chose. Returns its order number. */
  async function joinWith(user_id: string, t: BalanceFor) {
    const how: HowToPay = { method: "balance" };
    const o = await ("pod_id" in t
      ? makeWhole(user_id, t.pod_id, how)
      : "window" in t
        ? schedule(user_id, t.window, how)
        : checkoutAlone(user_id, how));
    return o.pod.pod_id;
  }

  /** Picks the size or color for a brand item that was added without one. */
  async function chooseOption(user_id: string, product_id: string, option_id: string) {
    const old = (await store.listCart(user_id)).find((l) => l.product_id === product_id);
    const option = old?.brand?.options.find((o) => o.id === option_id && o.in_stock);
    if (!old?.brand || !option) throw new ApiError(404, "unknown_option", "That choice isn't available.");
    const { store: id, name, options, image_url, source_url, fetched_at } = old.brand;
    const line = brandLine({ store: id, name, options, image_url, source_url, fetched_at }, option, {
      state: "active",
      added_by: old.added_by,
      added_at: old.added_at,
    });
    await store.putCartLine(user_id, { ...line, qty: old.qty });
    if (line.product_id !== product_id) await store.deleteCartLine(user_id, product_id);
    return cart(user_id);
  }

  /**
   * Adds what's in the cart now to a building cart the member is already in. The old card hold is released, the
   * old items go back in the cart with the new ones, and one new hold covers them all, in the same cart.
   */
  async function addToMine(user_id: string, pod_id: string, how?: HowToPay) {
    const m = await member(user_id);
    const [pod, s, at, c] = await Promise.all([
      store.getPod(m.building_hash, pod_id),
      store.getShare(pod_id, user_id),
      now(),
      pricedCart(user_id),
    ]);
    if (!pod || pod.kind !== "shared" || !s) throw new ApiError(404, "not_found", "We couldn't find that cart.");
    if (pod.status !== "OPEN" || !joinable(pod, at))
      throw new ApiError(409, "cart_closed", "That cart is closing, so these items need another cart.", true);
    if (isBiltPayment(s.payment_id))
      throw new ApiError(
        409,
        "paid_with_bilt",
        "You paid for that cart with Bilt, and a Bilt payment can't change. Put these items in another cart.",
      );
    if (s.state !== "HELD" || !s.payment_id)
      throw new ApiError(409, "payment_pending", "We're still checking your payment. Give it a few seconds.", true);
    if (!c.lines.length) throw new ApiError(400, "empty_cart", "Add something to your cart first.");
    if (c.needs_review) throw new ApiError(409, "review_needed", "Review the items that were added for you first.");
    const { status } = await paymentsFor(a, s.payment_id).void(s.payment_id, `void_${s.share_id}`);
    if (status !== "voided")
      throw new ApiError(409, "payment_failed", "We couldn't change your hold, so nothing changed. Try again.", true);
    await store.releaseShare(s, "RELEASED");
    // Its saving goes too, or the same cart would count twice.
    await store.deleteLedger(user_id, s.joined_at);
    // The old items go back in the cart, so a new hold that fails leaves everything there to pay for again.
    for (const l of s.lines)
      await changeLine(user_id, l.product_id, (old) => ({ qty: (old?.qty ?? 0) + l.qty, state: "active" }));
    // Read the cart again: its total no longer counts the old part, and the new price depends on it.
    const fresh = await store.getPod(m.building_hash, pod_id);
    if (!fresh) throw new ApiError(404, "not_found", "We couldn't find that cart.");
    return pay(m, fresh, how);
  }

  /** The checker's worker says "for you to review", which isn't true when Pod orders. */
  const checked = (steps: PromptJob["agents"]) =>
    steps.map((x) => (x.id === "checker" && x.state === "done" ? { ...x, note: "Stock and prices checked" } : x));
  /** The list is ready but the order isn't, so the member keeps seeing progress. */
  const stillOrdering = (j: PromptJob): PromptJob =>
    j.auto && j.stage === "done" && !j.orders && j.added.length
      ? {
          ...j,
          stage: "ordering",
          agents: [...checked(j.agents), { id: "buyer", state: "working", note: "Joining the best cart and paying" }],
        }
      : j;

  /** Waits for the agents, then orders. It runs here because the agents' own worker can't pay for anything. */
  async function orderWhenReady(user_id: string, prompt_id: string) {
    try {
      const until = Date.now() + GIVE_UP_MS;
      for (;;) {
        const j = await store.getPrompt(user_id, prompt_id);
        if (!j || j.stage === "failed" || j.orders || Date.now() > until) return;
        if (j.stage === "done") return void (j.added.length && (await autoOrder(j)));
        await new Promise((r) => setTimeout(r, 700));
      }
    } catch (e) {
      console.error("auto order failed", prompt_id, e instanceof Error ? e.message : e);
    }
  }

  /**
   * Does what the member would: keeps what the agents found, joins the best cart and holds their saved card. They
   * asked for this when they sent the request. It only ever creates holds, like any tap on Pay; charging stays with
   * the lifecycle workflow.
   */
  async function autoOrder(j: PromptJob) {
    const { user_id } = j;
    if (!(await store.takeQuota(`auto#${j.prompt_id}`, 1))) return; // never twice for one request
    const orders: NonNullable<PromptJob["orders"]> = [];
    const left: string[] = [];
    let spent = 0;
    const how: HowToPay = { method: "saved" };
    const buy = async (what: string, cents: number, go: () => Promise<Placed>, title: (o: Placed) => string) => {
      if (spent + cents > AUTO_LIMIT_CENTS)
        return void left.push(`${what} would pass your ${dollars(AUTO_LIMIT_CENTS)} limit, so check it yourself.`);
      try {
        const o = await go();
        if (!["HELD", "CHARGED"].includes(o.share.state))
          return void left.push(`Your card didn't go through for ${what.toLowerCase()}.`);
        spent += o.share.pay_cents;
        orders.push({ pod_id: o.pod.pod_id, title: title(o), pay_cents: o.share.pay_cents });
      } catch (e) {
        console.error("auto order", j.prompt_id, e instanceof Error ? e.message : e);
        left.push(e instanceof ApiError ? `${what}: ${e.message}` : `${what} couldn't be ordered just now.`);
      }
    };

    const found = (await store.listCart(user_id)).filter((l) => l.added_by === "agent" && l.state === "review");
    for (const l of found) {
      if (!l.brand) await store.putCartLine(user_id, { ...l, state: "active" });
      else {
        // A color is safe to pick for someone. A size isn't.
        const any = BRANDS.find((b) => b.id === l.brand!.store)?.choice === "Color";
        const option = l.brand.option ?? (any ? l.brand.options.find((o) => o.in_stock) : undefined);
        if (option) await chooseOption(user_id, l.product_id, option.id);
      }
    }
    const c = await pricedCart(user_id);
    if (found.some((l) => !l.brand) && c.lines.length) {
      const { best_match, alone, cart_subtotal_cents, yours } = await matches(user_id);
      const mine = yours.find((y) => y.add);
      const aloneNow = () => checkoutAlone(user_id, how);
      const fills = cart_subtotal_cents >= DEFAULT_FEES.small_order_minimum_cents;
      // A new cart only makes sense if it fills by itself: nobody is watching to see whether neighbors turn up.
      const go = mine
        ? () => addToMine(user_id, mine.pod_id, how)
        : best_match
          ? () => makeWhole(user_id, best_match.pod_id, how)
          : fills
            ? () =>
                schedule(user_id, NEXT_WINDOW, how).catch((e) => {
                  if (e instanceof ApiError && e.code === "already_joined") return aloneNow();
                  throw e;
                })
            : aloneNow;
      const cents = mine?.add?.pay_cents ?? best_match?.you_pay_cents ?? alone.total_cents;
      await buy("Your groceries", cents, go, (o) =>
        o.kind === "shared" ? `Groceries, building cart ${o.pod.window}` : "Groceries, on their own",
      );
    }
    for (const id of new Set(found.flatMap((l) => (l.brand ? [l.brand.store] : [])))) {
      const name = BRANDS.find((b) => b.id === id)!.name;
      const bag = c.bags.find((b) => b.store === id);
      if (!bag?.ready) left.push(`Pick a size in your ${name} bag.`);
      else
        await buy(
          `Your ${name} bag`,
          bag.total_cents,
          () => checkoutAlone(user_id, how, id),
          () => `${name} order`,
        );
    }
    const now = (await store.getPrompt(user_id, j.prompt_id)) ?? j;
    const said = [
      ...orders.map((o) => `${o.title}: ${dollars(o.pay_cents)}.`),
      ...left,
      ...(now.missing.length ? [`Couldn't find ${new Intl.ListFormat("en-US").format(now.missing)}.`] : []),
    ];
    await store.putPrompt({
      ...now,
      orders,
      agents: [
        ...checked(now.agents),
        {
          id: "buyer",
          state: orders.length ? "done" : "failed",
          note: orders.length
            ? `Placed ${orders.length === 1 ? "your order" : `${orders.length} orders`}`
            : "Not ordered",
        },
      ],
      note: said.join(" "),
    });
  }

  return {
    /** Public settings for the card form. The secret key never leaves the server. */
    async paymentConfig(user_id: string) {
      const m = await member(user_id);
      return {
        mode: whop.mode,
        /** Null when members can only pay by card. */
        bilt: biltOffered ? a.biltPay.mode : null,
        /** The "Add to Bilt balance" preview can open Bilt's own test checkout. */
        balance_page: a.biltPay.mode === "live",
        /** This member's own saved card, as they'd recognize it. */
        saved_card: m.saved_card?.label ?? null,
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
    /** The member's own receipt address. Bilt doesn't share members' emails, so they give it to Pod once. */
    async setEmail(user_id: string, email: string) {
      const m = await member(user_id);
      await store.putMember({ ...m, email: email.trim().toLowerCase() });
      return { email: email.trim().toLowerCase() };
    },
    async home(user_id: string) {
      const [m, c, cat, ledger, at] = await Promise.all([
        member(user_id),
        cart(user_id),
        catalog(),
        store.listLedger(user_id),
        now(),
      ]);
      const pods = await openPods(m, at);
      const month = ledger.filter((e) => e.at.slice(0, 7) === at.toISOString().slice(0, 7));
      return {
        building: m.building_name,
        unit: m.unit,
        /** The member's own receipt address (only ever shown to them). */
        email: m.email ?? null,
        /** Set once they've saved a card. The AI shopper can then order by itself, up to the limit. */
        auto: m.saved_card ? { card: m.saved_card.label, limit_cents: AUTO_LIMIT_CENTS } : null,
        /** The sample resident says so; a member who signed in with Bilt sees their own lease. */
        demo_account: m.demo,
        open_carts: pods.length,
        /** A real building whose open carts come from sample neighbors. */
        sample_neighbors: !m.demo && pods.some((p) => p.demo),
        saved: {
          month: at.toLocaleDateString("en-US", { month: "short", timeZone: "America/New_York" }),
          cents: month.reduce((n, e) => n + e.saved_cents, 0),
          carts: month.length,
        },
        categories: CATEGORIES,
        /** No finished carts yet, so there is nothing to buy "again". */
        is_new: ledger.length === 0,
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
    setItem: (u: string, id: string, qty: number) =>
      isBrand(id) ? changeBrandLine(u, id, qty) : changeLine(u, id, () => ({ qty, state: "active" })),
    chooseOption,
    /** Accepts every grocery an agent added. Brand items are accepted in their own bag. */
    async keepAll(user_id: string) {
      const lines = (await store.listCart(user_id)).filter((l) => l.state === "review" && !l.brand);
      await Promise.all(lines.map((l) => store.putCartLine(user_id, { ...l, state: "active" })));
      return cart(user_id);
    },
    matches,
    /** Every open grocery cart in the building, for members with or without something in their own cart. */
    async carts(user_id: string) {
      const [m, at] = await Promise.all([member(user_id), now()]);
      const pods = (await openPods(m, at)).filter((p) => p.store === STORE);
      const carts = await Promise.all(
        pods.map(async (p) => ({
          ...serializePod(p),
          closes_in_s: secondsLeft(p, at),
          delivery: deliveryTime(p),
          can_join: joinable(p, at),
          /** Whether this member is in it. Never says who else is. */
          joined: (await store.getShare(p.pod_id, user_id))?.state === "HELD",
        })),
      );
      return { carts: carts.sort((x, y) => x.closes_in_s - y.closes_in_s) };
    },
    /** Opens Bilt's test checkout for what's in the cart, or one brand's bag. Nothing is joined or ordered yet. */
    async openBalance(user_id: string, amount_cents: number, brand?: string, target?: BalanceFor) {
      const m = await member(user_id);
      const cart = await pricedCart(user_id);
      const bought = (brand ? cart.brand_lines.filter((l) => l.store === brand) : cart.lines).map((l) => ({
        product_id: l.product_id,
        name: l.name,
        qty: l.qty,
        unit_price_cents: l.unit_price_cents,
      }));
      const subtotal_cents = subtotalCents(bought);
      const rest = amount_cents - subtotal_cents;
      if (!bought.length || rest < 0) throw new ApiError(409, "cart_changed", "Your cart changed. Please try again.");
      const id = newId("balance");
      const page = await a.biltPay.openPreview({
        pod_id: id,
        share_id: id,
        user_id: m.user_id,
        lines: bought,
        fee_cents: rest,
      });
      if (!page) throw new ApiError(400, "not_available", "Bilt's checkout isn't available here.");
      previews.set(id, {
        user_id,
        payment_id: page.payment_id,
        amount_cents,
        items: bought.map((l) => l.product_id),
        ...(!brand && target && { target }),
      });
      return page.url;
    },
    /**
     * Back from Bilt. Once Bilt says the test payment went through, groceries join their building cart (or are ordered
     * alone), and a brand's bag is just emptied. Safe to ask again: it only joins once.
     */
    async finishBalance(user_id: string, id: string) {
      const p = previews.get(id);
      if (!p || p.user_id !== user_id) throw new ApiError(404, "not_found", "We couldn't find that payment.");
      const status = await a.biltPay.getStatus(p.payment_id);
      let pod_id: string | undefined;
      if (status === "paid" && p.target) {
        p.joining ??= joinWith(user_id, p.target).catch((e) => {
          p.joining = undefined;
          throw e;
        });
        pod_id = await p.joining;
      } else if (status === "paid") {
        await Promise.all(p.items.map((i) => store.deleteCartLine(user_id, i)));
        p.items = [];
      }
      return { paid: status === "paid", left: status === "failed", amount_cents: p.amount_cents, pod_id };
    },
    /** Where to send this member to finish their own Bilt payment, or null if there's nothing left to pay. */
    async biltPayUrl(user_id: string, pod_id: string) {
      const m = await member(user_id);
      const before = await store.getShare(pod_id, user_id);
      if (before) await refresh(before);
      const [s, pod] = await Promise.all([store.getShare(pod_id, user_id), store.getPod(m.building_hash, pod_id)]);
      if (!s || !pod || s.state !== "OPEN" || !isBiltPayment(s.payment_id)) return null;
      const url = await a.biltPay.payUrl(s, pod.kind);
      // Bilt won't open the same page twice. Let them start a new payment; this one is refunded if it's ever paid.
      if (!url) await failShare(s);
      return url;
    },
    makeWhole,
    addToMine,
    schedule,
    checkoutAlone,
    async prompt(user_id: string, text: string, auto = false) {
      const m = await member(user_id);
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
        started_at: new Date().toISOString(),
        stage: "queued",
        agents: [],
        added: [],
        already: [],
        missing: [],
        note: null,
        ...(auto && m.saved_card && { auto: true }),
      };
      await store.putPrompt(job);
      if (a.prompts) await a.prompts.send({ user_id, prompt_id: job.prompt_id });
      else await startPrompt?.(job);
      if (job.auto) void orderWhenReady(user_id, job.prompt_id);
      return serializeOwnPrompt(job, user_id);
    },
    async promptStatus(user_id: string, prompt_id: string) {
      const j = await store.getPrompt(user_id, prompt_id);
      if (!j) throw new ApiError(404, "not_found", "We couldn't find that request.");
      return serializeOwnPrompt(gaveUp(stillOrdering(j)), user_id);
    },
    brands: () =>
      BRANDS.map(({ id, name, host, category, blurb, choice, tries }) => ({
        id,
        name,
        host,
        category,
        blurb,
        choice,
        tries,
      })),
    /** Items from a brand's own product pages: a first look, a search, or a pasted product link. */
    async visitBrand(user_id: string, ask: { store: BrandId; query?: string } | { url: string }) {
      await member(user_id);
      const page = "url" in ask ? brandPage(ask.url) : null;
      if ("url" in ask && !page)
        throw new ApiError(
          400,
          "bad_link",
          `Paste a product link from ${new Intl.ListFormat("en-US", { type: "disjunction" }).format(BRANDS.map((b) => b.host.replace("www.", "")))}.`,
        );
      const browsing = "store" in ask && !ask.query;
      const ready = browsing ? await store.getVisit(shelf(ask.store).user_id, ask.store) : null;
      if (ready && Date.now() - Date.parse(ready.started_at) < SHELF_MS) {
        const mine: BrandVisit = { ...ready, user_id, visit_id: newId("vis") };
        await store.putVisit(mine);
        return serializeOwnVisit(mine, user_id);
      }
      const hour = new Date().toISOString().slice(0, 13);
      if (
        !(await store.takeQuota(`visit#${user_id}#${hour}`, VISITS_PER_HOUR)) ||
        !(await store.takeQuota(`visit#${hour.slice(0, 10)}`, VISITS_PER_DAY))
      )
        throw new ApiError(429, "too_many", "That's enough browsing for now. Try again later.", true);
      const job: BrandVisit = {
        visit_id: newId("vis"),
        user_id,
        store: "url" in ask ? page!.store : ask.store,
        query: "url" in ask ? null : (ask.query ?? null),
        url: page?.url ?? null,
        started_at: new Date().toISOString(),
        stage: "queued",
        products: [],
        note: null,
        demo: false,
      };
      await store.putVisit(job);
      if (a.visits) await a.visits.send({ user_id, visit_id: job.visit_id });
      else await startVisit?.(job);
      return serializeOwnVisit(job, user_id);
    },
    async brandVisit(user_id: string, visit_id: string) {
      const j = await store.getVisit(user_id, visit_id);
      if (!j) throw new ApiError(404, "not_found", "We couldn't find that. Search again.");
      return serializeOwnVisit(gaveUp(j), user_id);
    },
    /** Adds what a visit found. The name and price come from the page Pod read, never from the browser asking. */
    async addFromBrand(user_id: string, visit_id: string, source_url: string, option_id: string) {
      const p = (await store.getVisit(user_id, visit_id))?.products.find((x) => x.source_url === source_url);
      if (!p) throw new ApiError(404, "not_found", "We couldn't find that. Search again.");
      const option = p.options.find((o) => o.id === option_id);
      if (!option?.in_stock) throw new ApiError(409, "sold_out", "That one is sold out. Pick another.");
      const line = brandLine(p, option, {
        state: "active",
        added_by: "member",
        added_at: (await now()).toISOString(),
      });
      const old = (await store.listCart(user_id)).find((l) => l.product_id === line.product_id);
      await store.putCartLine(user_id, { ...line, qty: Math.min(50, (old?.qty ?? 0) + 1) });
      return cart(user_id);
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
      const all = (await Promise.all(pods.map(async (p) => ({ p, s: await store.getShare(p.pod_id, user_id) })))).sort(
        (x, y) => x.p.closes_at.localeCompare(y.p.closes_at),
      );
      const those = (states: ShareState[]) =>
        all.flatMap(({ p, s }) =>
          s && states.includes(s.state) ? [{ pod: serializePod(p), share: serializeOwnShare(s, user_id) }] : [],
        );
      return {
        pods: those(ACTIVE),
        /** Carts that closed without an order. The member paid nothing, or got it back. */
        // A hold released while the cart is open is being swapped for a bigger one, so it hasn't ended.
        ended: those(["RELEASED", "REFUNDED"]).filter((o) => o.pod.status !== "OPEN"),
      };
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
