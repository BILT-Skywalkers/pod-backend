import { describe, expect, it, vi } from "vitest";
import { LiveWhop, decimalToCents, fromStatus } from "../src/index.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const make = (f: typeof fetch) => new LiveWhop({ apiKey: "test-key", accountId: "biz_test", env: "sandbox", fetch: f });
const hold = {
  share_id: "shr_1",
  pod_id: "pod_1",
  amount_cents: 2446,
  confirmation_token: "ctok_1",
  idempotency_key: "hold_shr_1",
};

describe("live Whop client", () => {
  it("refuses to run outside the sandbox", () => {
    expect(() => new LiveWhop({ apiKey: "k", accountId: "biz_x", env: "production" })).toThrow(/sandbox/);
  });
  it("asks for a hold, not a charge, tagged with the pod and share", async () => {
    const f = vi.fn<typeof fetch>(async (u) =>
      String(u).endsWith("/status")
        ? json({ id: "pay_1", status: "requires_capture" })
        : json({ id: "pay_1", status: "open", client_secret: "s", total: { amount: "24.46", currency: "usd" } }, 201),
    );
    expect(await make(f).createHold(hold)).toEqual({
      payment_id: "pay_1",
      status: "authorized",
      client_secret: "s",
      amount_cents: 2446,
    });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://sandbox-api.whop.com/api/v1/payments");
    expect(JSON.parse(init!.body as string)).toMatchObject({
      capture: false,
      confirmation_token: "ctok_1",
      variant: { initial_price: 24.46 },
      metadata: { pod_id: "pod_1", share_id: "shr_1" },
    });
    expect((init!.headers as Record<string, string>)["Idempotency-Key"]).toBe("hold_shr_1");
  });
  it("retries a dropped request once, with the same idempotency key", async () => {
    let n = 0;
    const f = vi.fn<typeof fetch>(async () => {
      if (n++ === 0) throw new TypeError("dropped");
      return json({ id: "pay_1", status: "canceled" });
    });
    await make(f).capture("pay_1", "cap_1");
    expect(f.mock.calls.map(([, i]) => (i!.headers as Record<string, string>)["Idempotency-Key"])).toEqual([
      "cap_1",
      "cap_1",
    ]);
  });
  it("maps statuses and amounts", () => {
    expect(fromStatus({ id: "p", status: "requires_confirmation", last_payment_error: {} })).toBe("failed");
    expect(fromStatus({ id: "p", status: "requires_confirmation", last_payment_error: null })).toBe("pending");
    expect(["24.46", "24.4", "24", "0.07", "24.4600"].map(decimalToCents)).toEqual([2446, 2440, 2400, 7, 2446]);
    expect(() => decimalToCents("1e3")).toThrow();
  });
});
