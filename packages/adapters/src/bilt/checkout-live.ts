/**
 * Bilt Checkout (staging), from developers.bilt.com Checkout quick start + OpenAPI v0.3.0.
 * Server to server only: the client secret never reaches a browser.
 *
 * One pod = one hosted checkout session. Creating it returns `pending`; the order is paid on Bilt's hosted page
 * (link from `payLink`), and the lifecycle polls `getStatus` until Bilt says COMPLETED/CAPTURED or a dead end.
 * The page's launch code is single-use and lasts ~5 minutes; POSTing again with the same Idempotency-Key returns
 * the same session with a fresh code, which is what `payLink` does.
 */
import type { BiltCheckout, OrderRequest, OrderStatus } from "./index.ts";

export interface LiveCheckoutOptions {
  apiUrl: string;
  tokenUrl: string;
  pageUrl: string;
  clientId?: string;
  clientSecret?: string;
  /** Where Bilt's page sends the payer afterwards; `{pod_id}` is filled in. Must be https or http://localhost. */
  returnUrl: string;
}

export function sessionBody(o: OrderRequest, returnUrl: string) {
  const back = returnUrl.replace("{pod_id}", encodeURIComponent(o.pod_id));
  return {
    integratorCustomerId: o.pod_id,
    orderId: o.pod_id,
    lineItems: o.lines.map((l) => ({
      integratorSkuId: l.product_id,
      title: l.name ?? l.product_id,
      lineItemType: "PRODUCT",
      quantity: l.qty,
      unitPriceCents: l.unit_price_cents ?? 0,
      amountCents: (l.unit_price_cents ?? 0) * l.qty,
      currency: "USD",
    })),
    metadata: { podId: o.pod_id, dropoff: o.dropoff },
    redirectOverrides: { paymentSuccess: back, sessionCancel: back, sessionExpired: back },
  };
}

export function statusFrom(bilt: string | undefined): OrderStatus {
  if (bilt === "COMPLETED" || bilt === "CAPTURED") return "confirmed";
  if (bilt === "CANCELLED" || bilt === "EXPIRED" || bilt === "FAILED" || bilt === "REVERSED") return "failed";
  return "pending"; // OPEN, or anything new: never treat the unknown as failed, or we'd refund a paid order
}

export class LiveBiltCheckout implements BiltCheckout {
  readonly mode = "live" as const;
  private o: LiveCheckoutOptions;
  private token: { value: string; until: number } | null = null;
  constructor(o: LiveCheckoutOptions) {
    if (!o.clientId || !o.clientSecret)
      throw new Error("BILT_CHECKOUT_MODE=live needs BILT_CHECKOUT_CLIENT_ID and BILT_CHECKOUT_CLIENT_SECRET");
    if (!/staging/.test(o.apiUrl)) throw new Error("Bilt Checkout stays on staging for the hackathon");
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
    });
    const t = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    if (!r.ok || !t.access_token) throw new Error(`Bilt Checkout token failed (${r.status})`);
    this.token = { value: t.access_token, until: Date.now() + ((t.expires_in ?? 300) - 30) * 1000 };
    return t.access_token;
  }

  private async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const go = async () =>
      fetch(this.o.apiUrl + path, {
        method,
        headers: { authorization: `Bearer ${await this.getToken()}`, "content-type": "application/json", ...headers },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    let r = await go().catch((e: Error & { cause?: { code?: string } }) => {
      throw new Error(`Can't reach Bilt Checkout at ${new URL(this.o.apiUrl).host}: ${e.cause?.code ?? e.message}`);
    });
    if (r.status === 401) {
      this.token = null;
      r = await go();
    }
    const j = (await r.json().catch(() => ({}))) as { data?: Record<string, string>; error?: unknown };
    if (!r.ok)
      throw new Error(`Bilt Checkout ${method} ${path} failed (${r.status}): ${JSON.stringify(j).slice(0, 300)}`);
    return (j.data ?? j) as Record<string, string>;
  }

  private create(o: OrderRequest) {
    return this.call("POST", "/checkout-sessions", sessionBody(o, this.o.returnUrl), {
      "Idempotency-Key": o.idempotency_key,
    });
  }

  async placeOrder(o: OrderRequest) {
    const d = await this.create(o);
    console.log(`Bilt checkout session ${d.sessionId} for ${o.pod_id} is ${d.status}`);
    return { session_id: d.sessionId!, status: statusFrom(d.status) };
  }

  async getStatus(session_id: string) {
    return statusFrom((await this.call("GET", `/checkout-sessions/${encodeURIComponent(session_id)}`)).status);
  }

  /** A fresh link to Bilt's hosted page for the same session (same Idempotency-Key, new launch code). */
  async payLink(o: OrderRequest) {
    const d = await this.create(o);
    return `${this.o.pageUrl}/${d.sessionId}#launchCode=${encodeURIComponent(d.launchCode ?? "")}`;
  }
}
