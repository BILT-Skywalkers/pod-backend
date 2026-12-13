/**
 * "Pay with Bilt": each member pays for their own share on Bilt's page, as a guest or
 * signed in to Bilt. From the Checkout SDK reference at developers.bilt.com/docs.
 *
 * Bilt's authorize-now, capture-later is still "planned", so a Bilt payment is taken when the member joins and
 * refunded if the cart doesn't go ahead. Cards through Whop are held instead. Server to server only: the client
 * secret never reaches a browser, and a payment only counts once Bilt itself says so.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Share } from "../../../core/src/index.ts";
import { MockWhop, type HoldResult, type PaymentStatus, type WhopPayments } from "../whop/index.ts";

export type Payments = Pick<WhopPayments, "getStatus" | "capture" | "void" | "refund">;
/** What Bilt's page needs to know about a payment. */
export type PaidFor = Pick<Share, "share_id" | "pod_id" | "user_id" | "lines" | "fee_cents" | "tax_cents">;
const FEE = { shared: "Your part of the fees", alone: "Store fees", preview: "Fees and tax" };
export interface BiltPay extends Payments {
  readonly mode: "mock" | "live";
  /** Opens a payment for exactly this share. Nothing is paid until the member finishes on Bilt's page. */
  createPayment(s: Share, kind: "shared" | "alone"): Promise<HoldResult>;
  /** Where to send the member to pay. Null when Bilt won't reopen this payment, so it needs a new one. */
  payUrl(s: Share, kind: "shared" | "alone"): Promise<string | null>;
  /**
   * The "Add to Bilt balance" preview: a page on Bilt's staging checkout that isn't tied to any cart or order, so
   * the test payment buys nothing. Null without Bilt's keys.
   */
  openPreview(s: PaidFor): Promise<{ payment_id: string; url: string } | null>;
}
export const isBiltPayment = (payment_id: string | null) => /^(mock_)?bilt_/.test(payment_id ?? "");

/** The right service for a payment, whichever way the member paid. */
export function paymentsFor(a: { whop: WhopPayments; biltPay: BiltPay }, payment_id: string): Payments {
  if (payment_id.startsWith("mock_bilt_")) return a.biltPay.mode === "mock" ? a.biltPay : new MockBiltPay();
  if (payment_id.startsWith("bilt_")) {
    // Never let a server without Bilt's keys guess what happened to real money.
    if (a.biltPay.mode !== "live") throw new Error(`${payment_id} needs BILT_CHECKOUT_MODE=live`);
    return a.biltPay;
  }
  // Seeded neighbors have made-up payments, so they never reach Whop even when it's live.
  return payment_id.startsWith("mock_pay_") && a.whop.mode === "live" ? new MockWhop() : a.whop;
}

/** Only this member's own groceries and fee. Built from the saved share, so asking twice sends the same thing. */
export function sessionBody(s: PaidFor, kind: keyof typeof FEE, returnUrl: string) {
  const back = returnUrl.replace("{pod_id}", encodeURIComponent(s.pod_id));
  const line = (integratorSkuId: string, title: string, quantity: number, unitPriceCents: number) => ({
    integratorSkuId,
    title: title.slice(0, 100),
    lineItemType: "PRODUCT",
    quantity,
    unitPriceCents,
    amountCents: unitPriceCents * quantity,
    currency: "USD",
  });
  return {
    integratorCustomerId: `pod-${createHash("sha256").update(s.user_id).digest("hex").slice(0, 32)}`,
    orderId: s.share_id,
    lineItems: [
      ...s.lines.map((l) => line(l.product_id, l.name, l.qty, l.unit_price_cents)),
      ...(s.fee_cents > 0 ? [line("pod-fee", FEE[kind], 1, s.fee_cents)] : []),
      // Bilt's total must equal what Pod showed, so this member's own sales tax is its own line.
      ...((s.tax_cents ?? 0) > 0 ? [line("sales-tax", "Sales tax", 1, s.tax_cents!)] : []),
    ],
    metadata: { podId: s.pod_id, shareId: s.share_id },
    redirectOverrides: { paymentSuccess: back, sessionCancel: back, sessionExpired: back },
  };
}

export function statusFrom(bilt: string): PaymentStatus {
  if (bilt === "COMPLETED" || bilt === "CAPTURED") return "paid";
  if (bilt === "CANCELLED" || bilt === "EXPIRED" || bilt === "FAILED") return "failed";
  if (bilt === "REVERSED") return "refunded";
  if (bilt === "OPEN") return "requires_action";
  return "pending"; // anything new: never treat the unknown as paid or failed
}

const Session = z.object({
  sessionId: z.string().min(1),
  status: z.string(),
  launchCode: z.string().nullish(),
  checkoutPaymentId: z.string().nullish(),
  amounts: z.object({ subtotalCents: z.number().int() }).nullish(),
});
class BiltError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}
export interface LiveBiltPayOptions {
  apiUrl: string;
  tokenUrl: string;
  pageUrl: string;
  clientId?: string;
  clientSecret?: string;
  /** Where Bilt sends the member afterwards; `{pod_id}` is filled in. Must be https or http://localhost. */
  returnUrl: string;
}

export class LiveBiltPay implements BiltPay {
  readonly mode = "live" as const;
  private o: LiveBiltPayOptions;
  private token: { value: string; until: number } | null = null;
  constructor(o: LiveBiltPayOptions) {
    if (!o.clientId || !o.clientSecret)
      throw new Error("BILT_CHECKOUT_MODE=live needs BILT_CHECKOUT_CLIENT_ID and BILT_CHECKOUT_CLIENT_SECRET");
    for (const url of [o.apiUrl, o.tokenUrl, o.pageUrl])
      if (!new URL(url).hostname.startsWith("staging."))
        throw new Error("Bilt Checkout stays on staging for the hackathon");
    this.o = o;
  }

  private async getToken() {
    if (this.token && Date.now() < this.token.until) return this.token.value;
    const r = await fetch(this.o.tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: this.o.clientId!,
        client_secret: this.o.clientSecret!,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const t = z
      .object({ access_token: z.string(), expires_in: z.number().default(300) })
      .safeParse(await r.json().catch(() => null));
    if (!r.ok || !t.success) throw new Error(`Bilt Checkout token failed (${r.status})`);
    this.token = { value: t.data.access_token, until: Date.now() + (t.data.expires_in - 30) * 1000 };
    return this.token.value;
  }

  private async call(method: string, path: string, body?: unknown, key?: string): Promise<unknown> {
    const go = async () =>
      fetch(this.o.apiUrl + path, {
        method,
        headers: {
          authorization: `Bearer ${await this.getToken()}`,
          "content-type": "application/json",
          ...(key && { "Idempotency-Key": key }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15_000),
      });
    let r = await go();
    if (r.status === 401) {
      this.token = null;
      r = await go();
    }
    const j = (await r.json().catch(() => null)) as { data?: unknown; error?: { code?: string } } | null;
    const code = String(j?.error?.code ?? "unknown");
    if (!r.ok) throw new BiltError(`Bilt Checkout ${method} failed (${r.status} ${code})`, code);
    return j?.data ?? j;
  }

  private open = async (s: Share, kind: "shared" | "alone") =>
    Session.parse(
      await this.call("POST", "/checkout-sessions", sessionBody(s, kind, this.o.returnUrl), `pay_${s.share_id}`),
    );
  private read = async (payment_id: string) =>
    Session.parse(await this.call("GET", `/checkout-sessions/${encodeURIComponent(payment_id.slice("bilt_".length))}`));

  async createPayment(s: Share, kind: "shared" | "alone") {
    const d = await this.open(s, kind);
    return {
      payment_id: `bilt_${d.sessionId}`,
      status: statusFrom(d.status),
      client_secret: null,
      amount_cents: d.amounts?.subtotalCents ?? null,
    };
  }
  /** Launch codes work once. Asking again gives a fresh one, until the member has opened the page with it. */
  async payUrl(s: Share, kind: "shared" | "alone") {
    const d = await this.open(s, kind);
    if (!d.launchCode) return null;
    return this.pageFor(d.sessionId, d.launchCode);
  }
  async openPreview(s: PaidFor) {
    const back = new URL(`/bilt-balance/${encodeURIComponent(s.pod_id)}`, this.o.returnUrl).href;
    const d = Session.parse(
      await this.call("POST", "/checkout-sessions", sessionBody(s, "preview", back), `pay_${s.share_id}`),
    );
    if (!d.launchCode) throw new Error("Bilt Checkout gave no page to open");
    return { payment_id: `bilt_${d.sessionId}`, url: this.pageFor(d.sessionId, d.launchCode) };
  }
  private pageFor = (id: string, code: string) =>
    `${this.o.pageUrl}/${encodeURIComponent(id)}#launchCode=${encodeURIComponent(code)}`;
  getStatus = async (id: string) => statusFrom((await this.read(id)).status);
  /** Already paid, so "charging" it only checks that it still is. */
  async capture(id: string) {
    const status = await this.getStatus(id);
    return { status: status === "refunded" ? ("voided" as const) : status };
  }
  /** Bilt has no void: an unpaid page ends by itself. */
  void = (id: string) => this.capture(id);
  async refund(id: string, amount: number | "full", key: string) {
    const d = await this.read(id);
    if (statusFrom(d.status) === "refunded") return { status: "refunded" as const };
    if (!d.checkoutPaymentId) throw new Error(`${id} has no payment to refund`);
    try {
      await this.call(
        "POST",
        `/payments/${encodeURIComponent(d.checkoutPaymentId)}/refunds`,
        amount === "full" ? {} : { amountCents: amount },
        key,
      );
    } catch (e) {
      const already = e instanceof BiltError && ["REFUND_ALREADY_EXISTS", "FULL_REFUND_IN_PROGRESS"].includes(e.code);
      if (amount !== "full" || !already) throw e;
    }
    return { status: amount === "full" ? ("refunded" as const) : ("paid" as const) };
  }
}

/** Opening the payment link counts as paying, so the whole flow runs without Bilt. */
export class MockBiltPay implements BiltPay {
  readonly mode = "mock" as const;
  private state = new Map<string, PaymentStatus>();
  async createPayment(s: Share) {
    const payment_id = `mock_bilt_${s.share_id}`;
    this.state.set(payment_id, "requires_action");
    return { payment_id, status: "requires_action" as const, client_secret: null, amount_cents: s.pay_cents };
  }
  async payUrl(s: Share): Promise<string | null> {
    this.state.set(`mock_bilt_${s.share_id}`, "paid");
    return `/orders/${encodeURIComponent(s.pod_id)}`;
  }
  openPreview = async () => null;
  getStatus = async (id: string) => this.state.get(id) ?? "paid";
  capture = async (id: string) => ({ status: await this.getStatus(id) });
  void = (id: string) => this.capture(id);
  async refund(id: string) {
    this.state.set(id, "refunded");
    return { status: "refunded" as const };
  }
}
