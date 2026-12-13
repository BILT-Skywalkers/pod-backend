/** Amounts are integer cents here; the live client converts to Whop's decimal units at the edge. */
export interface HoldRequest {
  share_id: string;
  pod_id: string;
  amount_cents: number;
  /** From Whop's payment form. Omitted when charging a saved card. */
  confirmation_token?: string;
  saved?: { member_id: string; payment_method_id: string };
  idempotency_key: string;
}
export type PaymentStatus = "requires_action" | "authorized" | "paid" | "voided" | "failed" | "pending" | "refunded";
export interface HoldResult {
  payment_id: string;
  status: PaymentStatus;
  /** Lets the buyer's own browser finish a bank step. Only ever sent to that buyer. */
  client_secret: string | null;
  /** What Whop will hold, when it reports it. */
  amount_cents: number | null;
}
export interface SavedCard {
  /** For showing to the member, like "Visa •••• 4242". */
  label: string;
  member_id: string;
  payment_method_id: string;
}
export interface WhopPayments {
  readonly mode: "mock" | "live";
  /** The Whop account the card form collects for. Null on the mock. */
  readonly accountId: string | null;
  createHold(r: HoldRequest): Promise<HoldResult>;
  /** The card the buyer agreed to save with this payment, or null if there isn't one. */
  savedCard(payment_id: string): Promise<SavedCard | null>;
  getStatus(payment_id: string): Promise<PaymentStatus>;
  capture(payment_id: string, idempotency_key: string): Promise<{ status: PaymentStatus }>;
  void(payment_id: string, idempotency_key: string): Promise<{ status: PaymentStatus }>;
  refund(
    payment_id: string,
    amount_cents: number | "full",
    idempotency_key: string,
  ): Promise<{ status: PaymentStatus }>;
}

/** Use confirmation_token "decline" to exercise the declined-card path. */
export class MockWhop implements WhopPayments {
  readonly mode = "mock" as const;
  readonly accountId = null;
  private payments = new Map<string, { amount: number; refunded: number; status: PaymentStatus }>();
  private seen = new Map<string, HoldResult>();
  private done = new Set<string>();

  async createHold(r: HoldRequest) {
    const prior = this.seen.get(r.idempotency_key);
    if (prior) return prior;
    const out = {
      payment_id: `mock_pay_${r.share_id}_${this.seen.size + 1}`,
      status: (r.confirmation_token === "decline" ? "failed" : "authorized") as PaymentStatus,
      client_secret: null,
      amount_cents: r.amount_cents,
    };
    this.payments.set(out.payment_id, { amount: r.amount_cents, refunded: 0, status: out.status });
    this.seen.set(r.idempotency_key, out);
    return out;
  }
  savedCard = async (): Promise<SavedCard | null> => ({
    label: "Visa •••• 4242",
    member_id: "mock_member",
    payment_method_id: "mock_card",
  });
  getStatus = async (id: string) => this.payments.get(id)?.status ?? "authorized";
  private move(id: string, from: PaymentStatus, to: PaymentStatus) {
    const p = this.payments.get(id) ?? { amount: 0, refunded: 0, status: from }; // seeded demo payments
    this.payments.set(id, p);
    if (p.status === to) return { status: to };
    if (p.status !== from) throw new Error(`payment ${id} is ${p.status}, expected ${from}`);
    p.status = to;
    return { status: to };
  }
  capture = async (id: string, _key: string) => this.move(id, "authorized", "paid");
  void = async (id: string, _key: string) => this.move(id, "authorized", "voided");
  async refund(id: string, amount: number | "full", key: string) {
    const p = this.payments.get(id) ?? { amount: Infinity, refunded: 0, status: "paid" as PaymentStatus };
    if (!["paid", "refunded"].includes(p.status)) throw new Error(`payment ${id} cannot be refunded`);
    if (this.done.has(key)) return { status: p.status };
    const cents = amount === "full" ? p.amount - p.refunded : amount;
    if (cents < 0 || p.refunded + cents > p.amount) throw new Error("refund exceeds the payment");
    this.done.add(key);
    p.refunded += cents;
    if (p.refunded === p.amount) p.status = "refunded";
    return { status: p.status };
  }
}
