import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../netlify/server/app.ts";
import { createService } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, statusFrom, type Adapters } from "../packages/adapters/src/index.ts";
import { DEMO_BUILDING, DEMO_USER_ID } from "../packages/core/src/index.ts";
import { runLifecycle } from "./lifecycle.ts";

const API = "https://staging.partnerapi.biltrewards.com/partner/checkout/v1";
const TOKEN = "https://staging.biltrewards.com/realms/enterprise-partner/protocol/openid-connect/token";

/** A stand-in for Bilt's staging Checkout API, holding sessions by Idempotency-Key as Bilt does. */
function fakeBilt() {
  const bilt = {
    tokens: 0,
    creates: [] as { key: string; body: any }[],
    status: "OPEN",
    launches: 0,
    expireTokenOnce: false,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url === TOKEN) {
        const p = new URLSearchParams(String(init.body));
        expect(p.get("grant_type")).toBe("client_credentials");
        expect(p.get("client_secret")).toBe("shh");
        bilt.tokens++;
        return Response.json({ access_token: `t${bilt.tokens}`, expires_in: 300 });
      }
      const h = new Headers(init.headers);
      if (bilt.expireTokenOnce) {
        bilt.expireTokenOnce = false;
        return Response.json({ error: "expired" }, { status: 401 });
      }
      expect(h.get("authorization")).toMatch(/^Bearer t\d$/);
      if (url === `${API}/checkout-sessions` && init.method === "POST") {
        const key = h.get("idempotency-key")!;
        bilt.creates.push({ key, body: JSON.parse(String(init.body)) });
        return Response.json({
          data: { sessionId: `sess_${key}`, launchCode: `code${++bilt.launches}`, status: bilt.status },
        });
      }
      if (url.startsWith(`${API}/checkout-sessions/`)) return Response.json({ data: { status: bilt.status } });
      return Response.json({}, { status: 404 });
    }),
  );
  return bilt;
}

const LIVE = {
  BILT_CHECKOUT_MODE: "live",
  BILT_CHECKOUT_CLIENT_ID: "partner-bilt-hackathon",
  BILT_CHECKOUT_CLIENT_SECRET: "shh",
};
let a: Adapters;
let minutes: number;
beforeEach(async () => {
  a = await createAdapters(loadConfig(LIVE));
  minutes = 0;
  const real = a.store.getClockOffset.bind(a.store);
  a.store.getClockOffset = async () => (await real()) + minutes * 60_000;
});
afterEach(() => vi.unstubAllGlobals());

describe("Bilt Checkout, live (against a fake staging API)", () => {
  it("places ONE building order, waits on Bilt's page, and confirms once Bilt says it's paid", async () => {
    const bilt = fakeBilt();
    const s = createService(a, null);
    await s.makeWhole(DEMO_USER_ID, "pod_42");
    let waits = 0;
    const steps = await runLifecycle(
      a,
      { building_hash: DEMO_BUILDING.hash, pod_id: "pod_42", force: true },
      async () => {
        minutes++;
        if (++waits === 1) {
          // While it waits, the member sees the button, and it opens Bilt's page with a fresh launch code.
          const o = await s.order(DEMO_USER_ID, "pod_42");
          expect(o.bilt_pay).toBe(true);
          const app = createApp(async () => a);
          const r = await app.request("/api/orders/pod_42/pay-bilt");
          expect(r.headers.get("location")).toMatch(
            /^https:\/\/staging\.biltrewards\.com\/checkout\/sess_order_.+#launchCode=code2$/,
          );
        }
        if (waits === 2) bilt.status = "COMPLETED"; // someone paid on Bilt's page
      },
    );
    expect(steps).toEqual([
      "lock:charge",
      "charge:order",
      "order:wait",
      "order:wait",
      "order:confirm",
      "confirm:release",
      "release:done",
    ]);
    expect((await a.store.getPod(DEMO_BUILDING.hash, "pod_42"))!.status).toBe("CONFIRMED");
    expect((await s.order(DEMO_USER_ID, "pod_42")).bilt_pay).toBe(false);

    // Both POSTs were the same order under the same key, so Bilt kept one session.
    expect(new Set(bilt.creates.map((c) => c.key)).size).toBe(1);
    expect(bilt.creates[1]!.body).toEqual(bilt.creates[0]!.body);
    const body = bilt.creates[0]!.body;
    expect(body).toMatchObject({
      integratorCustomerId: "pod_42",
      orderId: "pod_42",
      redirectOverrides: { paymentSuccess: "http://localhost:45454/orders/pod_42" },
    });
    expect(body.lineItems).toContainEqual({
      integratorSkuId: "bananas",
      title: "Bananas",
      lineItemType: "PRODUCT",
      quantity: 1,
      unitPriceCents: 199,
      amountCents: 199,
      currency: "USD",
    });
    const total = body.lineItems.reduce((n: number, l: { amountCents: number }) => n + l.amountCents, 0);
    expect(total).toBe(4046); // the whole building cart, not one member's share
    expect(bilt.tokens).toBe(1); // token reused
  });

  it("gets a new token once if Bilt says the old one expired", async () => {
    const bilt = fakeBilt();
    expect(await a.checkout.getStatus("x")).toBe("pending");
    bilt.expireTokenOnce = true;
    bilt.status = "CAPTURED";
    expect(await a.checkout.getStatus("x")).toBe("confirmed");
    expect(bilt.tokens).toBe(2);
  });

  it("maps Bilt's statuses, and never treats an unknown one as failed", () => {
    expect(
      ["OPEN", "COMPLETED", "CAPTURED", "CANCELLED", "EXPIRED", "FAILED", "REVERSED", "NEW_THING"].map(statusFrom),
    ).toEqual(["pending", "confirmed", "confirmed", "failed", "failed", "failed", "failed", "pending"]);
  });

  it("refuses to start without keys, or pointed anywhere but staging", async () => {
    await expect(createAdapters(loadConfig({ BILT_CHECKOUT_MODE: "live" }))).rejects.toThrow(/CLIENT_ID/);
    await expect(
      createAdapters(loadConfig({ ...LIVE, BILT_CHECKOUT_BASE_URL: "https://partnerapi.biltrewards.com/x" })),
    ).rejects.toThrow(/staging/);
  });

  it("the local close-now button gets a cart to Bilt's page, and only works on this machine", async () => {
    fakeBilt();
    const app = createApp(async () => a);
    const s = await app.service();
    await s.makeWhole(DEMO_USER_ID, "pod_42");
    const away = await app.request("http://pod.example.com/api/dev/close/pod_42", { method: "POST" });
    expect(away.status).toBe(404);
    expect((await app.request("/api/dev/close/pod_42", { method: "POST" })).status).toBe(200);
    await vi.waitFor(async () => expect((await s.order(DEMO_USER_ID, "pod_42")).bilt_pay).toBe(true));
  });

  it("mock mode never shows the Bilt button", async () => {
    const m = await createAdapters(loadConfig({}));
    const s = createService(m, null);
    await s.makeWhole(DEMO_USER_ID, "pod_42");
    expect((await s.order(DEMO_USER_ID, "pod_42")).bilt_pay).toBe(false);
  });
});
