import { z } from "zod";
import type { HoldRequest, HoldResult, PaymentStatus, SavedCard, WhopPayments } from "./index.ts";

const SANDBOX = "https://sandbox-api.whop.com/api/v1";
/** Request and response shapes below were written against this version. */
const API_VERSION = "2026-12-09-3";

const Payment = z.object({
  id: z.string(),
  status: z.string(),
  substatus: z.string().nullish(),
  client_secret: z.string().nullish(),
  total: z.object({ amount: z.string(), currency: z.string() }).nullish(),
});
const Status = z.object({ id: z.string(), status: z.string(), last_payment_error: z.object({}).nullish() });

export class WhopError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(`Whop ${status}: ${message}`);
    this.status = status;
  }
}
/** "24.46" to 2446 without going through a float. */
export function decimalToCents(s: string): number {
  const m = /^(\d+)(?:\.(\d{1,2})0*)?$/.exec(s);
  if (!m) throw new Error(`unexpected amount ${s}`);
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}
/** Whop takes a JSON number, so this is the only place cents leave integer form. */
const toAmount = (cents: number) => Number(`${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, "0")}`);

export function fromStatus(s: z.infer<typeof Status>): PaymentStatus {
  switch (s.status) {
    case "requires_capture":
      return "authorized";
    case "succeeded":
      return "paid";
    case "canceled":
      return "voided";
    case "requires_action":
      return "requires_action";
    case "requires_confirmation":
      return s.last_payment_error ? "failed" : "pending";
    default:
      return "pending";
  }
}

export interface WhopOptions {
  apiKey?: string;
  accountId?: string;
  env?: string;
  versionDate?: string;
  fetch?: typeof fetch;
}
export class LiveWhop implements WhopPayments {
  readonly mode = "live" as const;
  readonly accountId: string;
  private headers: Record<string, string>;
  private fetch: typeof fetch;
  constructor(o: WhopOptions) {
    if (o.env !== "sandbox")
      throw new Error("Whop runs in sandbox only until production is approved (WHOP_ENV=sandbox)");
    if (!o.apiKey || !o.accountId) throw new Error("WHOP_MODE=live needs WHOP_API_KEY and WHOP_COMPANY_ID");
    this.accountId = o.accountId;
    this.fetch = o.fetch ?? fetch;
    this.headers = {
      Authorization: `Bearer ${o.apiKey}`,
      "Api-Version-Date": o.versionDate ?? API_VERSION,
      "Content-Type": "application/json",
    };
  }
  private async call(method: string, path: string, body?: unknown, key?: string): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      let r: Response;
      try {
        r = await this.fetch(SANDBOX + path, {
          method,
          headers: { ...this.headers, ...(key && { "Idempotency-Key": key }) },
          ...(body !== undefined && { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(8_000),
        });
      } catch (e) {
        // Safe to repeat: reads have no effect and writes carry an idempotency key.
        if (attempt < 1) continue;
        throw new WhopError(0, e instanceof Error ? e.name : "network error");
      }
      if (r.ok) return r.json();
      if (r.status >= 500 && attempt < 1) continue;
      const text = await r.text();
      let message = text.slice(0, 200);
      try {
        message = JSON.parse(text).error?.message ?? message;
      } catch {
        // not JSON
      }
      throw new WhopError(r.status, message);
    }
  }

  async createHold(r: HoldRequest): Promise<HoldResult> {
    if (!r.confirmation_token && !r.saved) throw new WhopError(400, "a card is required");
    const p = Payment.parse(
      await this.call(
        "POST",
        "/payments",
        {
          account_id: this.accountId,
          capture: false,
          ...(r.confirmation_token ? { confirmation_token: r.confirmation_token } : { ...r.saved, off_session: true }),
          variant: {
            billing_type: "one_time",
            currency: "usd",
            initial_price: toAmount(r.amount_cents),
            visibility: "hidden",
            product: { external_identifier: "pod-grocery-share", title: "Pod grocery share", visibility: "hidden" },
          },
          metadata: { pod_id: r.pod_id, share_id: r.share_id },
        },
        r.idempotency_key,
      ),
    );
    return {
      payment_id: p.id,
      // The hold exists by now, so a failed status read must not look like a failed hold.
      status: await this.getStatus(p.id).catch(() => "pending" as const),
      client_secret: p.client_secret ?? null,
      amount_cents: p.total ? decimalToCents(p.total.amount) : null,
    };
  }
  async savedCard(id: string): Promise<SavedCard | null> {
    const p = z
      .object({
        member_id: z.string().nullish(),
        payment_method_id: z.string().nullish(),
        payment_instrument: z.object({ display_name: z.string().nullish() }).nullish(),
      })
      .parse(await this.call("GET", `/payments/${encodeURIComponent(id)}`));
    if (!p.member_id || !p.payment_method_id) return null;
    return {
      label: p.payment_instrument?.display_name ?? "Your saved card",
      member_id: p.member_id,
      payment_method_id: p.payment_method_id,
    };
  }
  async getStatus(id: string) {
    return fromStatus(Status.parse(await this.call("GET", `/payments/${encodeURIComponent(id)}/status`)));
  }
  async capture(id: string, key: string) {
    return {
      status: fromStatus(Status.parse(await this.call("POST", `/payments/${encodeURIComponent(id)}/capture`, {}, key))),
    };
  }
  async void(id: string, key: string) {
    // Some processors confirm later, so this can come back still authorized.
    await this.call("POST", `/payments/${encodeURIComponent(id)}/void`, {}, key);
    return { status: await this.getStatus(id) };
  }
  async refund(id: string, amount: number | "full", key: string) {
    const body = amount === "full" ? {} : { partial_amount: toAmount(amount) };
    const p = Payment.parse(await this.call("POST", `/payments/${encodeURIComponent(id)}/refund`, body, key));
    return { status: (p.substatus === "refunded" ? "refunded" : "paid") as PaymentStatus };
  }
}
