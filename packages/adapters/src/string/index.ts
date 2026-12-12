export interface AlonePriceCheck {
  total_cents: number;
  source_url: string;
  fetched_at: string;
  live_view_url: string | null;
  demo: boolean;
}
export interface StringClient {
  readonly mode: "mock" | "live";
  checkAlonePrice(i: {
    zip: string;
    items: { name: string; qty: number }[];
    fallback_total_cents: number;
  }): Promise<AlonePriceCheck>;
}
export class MockString implements StringClient {
  readonly mode = "mock" as const;
  checkAlonePrice = async (i: { fallback_total_cents: number }) => ({
    total_cents: i.fallback_total_cents,
    source_url: "demo://seeded-price",
    fetched_at: new Date().toISOString(),
    live_view_url: null,
    demo: true,
  });
}
