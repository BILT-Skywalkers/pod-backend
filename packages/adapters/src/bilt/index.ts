export interface Lease {
  name: string;
  unit: string;
  building_name: string;
  building_address: string;
  /** Bilt's ID for the property, and its ZIP or city, when Bilt gives them. Pod assigns its own ID from these. */
  property_id?: string;
  place?: string;
  dropoff: string;
}
/** Mock: everyone is the sample resident. Live: `live.ts`, reading the lease over the Bilt Member MCP. */
export interface BiltMember {
  readonly mode: "mock" | "live";
  readLease(access_token: string): Promise<Lease>;
  /** The member's email from their Bilt profile, when a Bilt tool shares it. Read-only, best effort. */
  readEmail?(access_token: string): Promise<string | null>;
}
export type OrderStatus = "pending" | "confirmed" | "failed";
/** The building's one store order. Simulated: Bilt Checkout takes payments (see pay.ts), it doesn't send groceries. */
export interface BiltCheckout {
  readonly mode: "mock" | "live";
  placeOrder(o: {
    pod_id: string;
    dropoff: string;
    lines: { product_id: string; qty: number }[];
    idempotency_key: string;
  }): Promise<{ session_id: string; status: OrderStatus }>;
  getStatus(session_id: string): Promise<OrderStatus>;
}
export type ConciergeResult = { available: false } | { available: true; items: { query: string; qty: number }[] };
/** Suggest-only. Never let a Concierge call place an order. */
export interface ConciergeClient {
  suggest(access_token: string, text: string): Promise<ConciergeResult>;
}

export class MockBiltMember implements BiltMember {
  readonly mode = "mock" as const;
  readLease = async () => ({
    name: "Demo Member",
    unit: "Apt 12F",
    building_name: "Riverside Lofts",
    building_address: "Demo address, not a real building",
    dropoff: "Package room, lobby",
  });
}
/** `failures` makes the next N orders fail, for the refund drill. */
export class MockBiltCheckout implements BiltCheckout {
  readonly mode = "mock" as const;
  private orders = new Map<string, OrderStatus>();
  private failures: number;
  constructor(failures = 0) {
    this.failures = failures;
  }
  async placeOrder(o: { idempotency_key: string }) {
    const session_id = `mock_bilt_${o.idempotency_key}`;
    if (!this.orders.has(session_id)) this.orders.set(session_id, this.failures-- > 0 ? "failed" : "confirmed");
    return { session_id, status: this.orders.get(session_id)! };
  }
  getStatus = async (id: string) => this.orders.get(id) ?? "failed";
}
export class UnavailableConcierge implements ConciergeClient {
  suggest = async (): Promise<ConciergeResult> => ({ available: false });
}
