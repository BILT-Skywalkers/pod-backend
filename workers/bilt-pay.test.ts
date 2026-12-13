import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../netlify/server/app.ts";
import { createService } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, statusFrom, type Adapters } from "../packages/adapters/src/index.ts";
import { DEMO_BUILDING, DEMO_USER_ID } from "../packages/core/src/index.ts";
import { runLifecycle } from "./lifecycle.ts";

const API = "https://staging.partnerapi.biltrewards.com/partner/checkout/v1";
const TOKEN = "https://staging.biltrewards.com/realms/enterprise-partner/protocol/openid-connect/token";
const TONIGHT = "pod_42";
const LIVE = {
  BILT_CHECKOUT_MODE: "live",
  BILT_CHECKOUT_CLIENT_ID: "partner-bilt-hackathon",
  BILT_CHECKOUT_CLIENT_SECRET: "shh",
};

interface Session {
  key: string;
  body: any;
  status: string;
  opened: boolean;
}
/** A stand-in for Bilt's staging Checkout API, written from its public reference. */
function fakeBilt() {
  const bilt = { tokens: 0, launches: 0, down: false, sessions: new Map<string, Session>(), refunds: [] as string[] };
  const read = (id: string) => {
    const s = bilt.sessions.get(id)!;
    const paid = ["COMPLETED", "REVERSED"].includes(s.status);
    const subtotalCents = s.body.lineItems.reduce((n: number, l: any) => n + l.amountCents, 0);
    return {
      sessionId: id,
      status: s.status,
      amounts: { subtotalCents, currency: "USD" },
      ...(paid && { checkoutPaymentId: `pay-${id}` }),
    };
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (bilt.down) throw new Error("network down");
      if (url === TOKEN) return Response.json({ access_token: `t${++bilt.tokens}`, expires_in: 300 });
      const h = new Headers(init.headers);
      expect(h.get("authorization")).toMatch(/^Bearer t\d$/);
      const key = h.get("idempotency-key")!;
      if (url === `${API}/checkout-sessions` && init.method === "POST") {
        const body = JSON.parse(String(init.body));
        const old = [...bilt.sessions].find(([, s]) => s.key === key);
        if (old && JSON.stringify(old[1].body) !== JSON.stringify(body)) return Response.json({}, { status: 409 });
        const id = old?.[0] ?? `s${bilt.sessions.size + 1}`;
        if (!old) bilt.sessions.set(id, { key, body, status: "OPEN", opened: false });
        const s = bilt.sessions.get(id)!;
        const launch = s.status === "OPEN" && !s.opened && { launchCode: `lc_${++bilt.launches}` };
        return Response.json({ data: { ...read(id), ...launch } }, { status: 201 });
      }
      const refund = url.match(/\/payments\/pay-(.+)\/refunds$/);
      if (refund && init.method === "POST") {
        if (bilt.refunds.includes(refund[1]!))
          return Response.json({ error: { code: "REFUND_ALREADY_EXISTS" } }, { status: 409 });
        expect(JSON.parse(String(init.body))).toEqual({}); // a full refund
        bilt.refunds.push(refund[1]!);
        bilt.sessions.get(refund[1]!)!.status = "REVERSED";
        return Response.json({ data: { status: "PROCESSING" } }, { status: 202 });
      }
      return Response.json({ data: read(url.split("/").at(-1)!) });
    }),
  );
  return bilt;
}

let a: Adapters;
let s: ReturnType<typeof createService>;
let bilt: ReturnType<typeof fakeBilt>;
let minutes: number;
beforeEach(async () => {
  bilt = fakeBilt();
  a = await createAdapters(loadConfig(LIVE));
  s = createService(a, null);
  minutes = 0;
  const real = a.store.getClockOffset.bind(a.store);
  a.store.getClockOffset = async () => (await real()) + minutes * 60_000;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const close = (pod_id = TONIGHT, onWait = () => {}) =>
  runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id, force: true }, async () => {
    minutes += 6;
    onWait();
  });
const total = async () => (await a.store.getPod(DEMO_BUILDING.hash, TONIGHT))!.total_cents;
const share = async (pod_id = TONIGHT) => (await a.store.getShare(pod_id, DEMO_USER_ID))!;
const whole = (method: "card" | "bilt") => s.makeWhole(DEMO_USER_ID, TONIGHT, { method });

describe("Pay with Bilt (against a stand-in for Bilt's staging API)", () => {
  it("asks Bilt for exactly the member's own share, and sends them to Bilt's page", async () => {
    const before = await total();
    const o = await whole("bilt");
    expect(o.share).toMatchObject({ state: "OPEN", paid_with: "bilt", pay_cents: 2446 });
    expect(await total()).toBe(before); // not in the cart until Bilt confirms

    const { body } = bilt.sessions.get("s1")!;
    expect(body.lineItems.reduce((n: number, l: any) => n + l.amountCents, 0)).toBe(2446);
    expect(body.lineItems.map((l: any) => l.title).sort()).toEqual(
      [...(await share()).lines.map((l) => l.name), "Your part of the fees"].sort(),
    );
    expect(body.orderId).toBe((await share()).share_id);
    expect(JSON.stringify(body)).not.toContain(DEMO_USER_ID);

    const r = await createApp(async () => a).request(`/api/orders/${TONIGHT}/pay-bilt`);
    expect(r.headers.get("location")).toMatch(/^https:\/\/staging\.biltrewards\.com\/checkout\/s1#launchCode=lc_2$/);
    expect(bilt.sessions.size).toBe(1);
  });

  it("puts the member in the cart once, only after Bilt says it's paid, and never touches Whop", async () => {
    const hold = vi.spyOn(a.whop, "createHold");
    const capture = vi.spyOn(a.whop, "capture");
    const before = await total();
    await whole("bilt");
    expect((await s.order(DEMO_USER_ID, TONIGHT)).share.state).toBe("OPEN"); // coming back proves nothing
    bilt.sessions.get("s1")!.status = "COMPLETED";
    await Promise.all([s.order(DEMO_USER_ID, TONIGHT), s.order(DEMO_USER_ID, TONIGHT)]);
    expect((await share()).state).toBe("HELD");
    expect(await total()).toBe(before + (await share()).subtotal_cents);

    await close();
    expect((await share()).state).toBe("CHARGED");
    expect((await a.store.getPod(DEMO_BUILDING.hash, TONIGHT))!.status).toBe("CONFIRMED");
    expect(bilt.refunds).toEqual([]);
    expect(hold).not.toHaveBeenCalled();
    expect(capture.mock.calls.every(([id]) => !id.includes("bilt_"))).toBe(true); // neighbors pay by card
  });

  it("previews Add to Bilt balance on Bilt's test checkout without making an order", async () => {
    const before = await total();
    const items = (await a.store.listCart(DEMO_USER_ID)).length;
    expect(items).toBeGreaterThan(0);
    const url = await s.openBalance(DEMO_USER_ID, 2446);
    expect(url).toMatch(/^https:\/\/staging\.biltrewards\.com\/checkout\/s1#launchCode=lc_1$/);
    const { body } = bilt.sessions.get("s1")!;
    expect(body.lineItems.reduce((n: number, l: any) => n + l.amountCents, 0)).toBe(2446);
    expect(JSON.stringify(body)).not.toContain(DEMO_USER_ID);
    const back = new URL(body.redirectOverrides.paymentSuccess);
    expect(back.href).toMatch(/^http:\/\/localhost:45454\/bilt-balance\/balance_/);
    const id = back.pathname.split("/").at(-1)!;

    // Coming back proves nothing, and nobody else can finish it.
    expect(await s.finishBalance(DEMO_USER_ID, id)).toEqual({ paid: false, left: false, amount_cents: 2446 });
    expect(await a.store.listCart(DEMO_USER_ID)).toHaveLength(items);
    await expect(s.finishBalance("someone-else", id)).rejects.toMatchObject({ status: 404 });

    bilt.sessions.get("s1")!.status = "COMPLETED";
    expect(await s.finishBalance(DEMO_USER_ID, id)).toEqual({ paid: true, left: false, amount_cents: 2446 });
    expect((await a.store.listCart(DEMO_USER_ID)).filter((l) => !l.brand)).toEqual([]);
    expect(await a.store.getShare(TONIGHT, DEMO_USER_ID)).toBeNull();
    expect(await total()).toBe(before);
    // Less than the items cost can't be right.
    await expect(s.openBalance(DEMO_USER_ID, 1)).rejects.toMatchObject({ code: "cart_changed" });
  });

  it("puts groceries paid through Add to Bilt balance into the building cart, then orders them", async () => {
    const before = await total();
    const mine = (await a.store.listCart(DEMO_USER_ID)).filter((l) => !l.brand).length;
    await s.openBalance(DEMO_USER_ID, 2446, undefined, { pod_id: TONIGHT });
    const id = new URL(bilt.sessions.get("s1")!.body.redirectOverrides.paymentSuccess).pathname.split("/").at(-1)!;
    expect((await s.finishBalance(DEMO_USER_ID, id)).pod_id).toBeUndefined();
    expect(await total()).toBe(before);

    bilt.sessions.get("s1")!.status = "COMPLETED";
    const twice = await Promise.all([s.finishBalance(DEMO_USER_ID, id), s.finishBalance(DEMO_USER_ID, id)]);
    expect(twice.map((r) => r.pod_id)).toEqual([TONIGHT, TONIGHT]);
    expect(await share()).toMatchObject({ state: "HELD", pay_cents: 2446 });
    expect(await total()).toBe(before + 2246);
    expect((await a.store.listCart(DEMO_USER_ID)).filter((l) => !l.brand)).toEqual([]);
    expect((await s.carts(DEMO_USER_ID)).carts.find((c) => c.pod_id === TONIGHT)!.joined).toBe(true);

    await close();
    expect((await s.order(DEMO_USER_ID, TONIGHT)).pod.status).toBe("CONFIRMED");
    expect((await s.savings(DEMO_USER_ID)).pending_cents).toBe(0);
    expect(mine).toBeGreaterThan(0);
  });

  it("gives the groceries back when a cart paid that way doesn't fill, and lists it as ended", async () => {
    await s.openBalance(DEMO_USER_ID, 2446, undefined, { window: "2026-12-14T18:30" });
    const id = new URL(bilt.sessions.get("s1")!.body.redirectOverrides.paymentSuccess).pathname.split("/").at(-1)!;
    bilt.sessions.get("s1")!.status = "COMPLETED";
    const { pod_id } = await s.finishBalance(DEMO_USER_ID, id);
    await runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id: pod_id!, force: true }, async () => {});
    const { pods, ended } = await s.myPods(DEMO_USER_ID);
    expect(pods.map((o) => o.pod.pod_id)).not.toContain(pod_id);
    expect(ended).toMatchObject([{ pod: { pod_id, status: "CANCELED" }, share: { state: "REFUNDED" } }]);
    expect((await s.cart(DEMO_USER_ID)).count).toBe(4);
  });

  it("refunds through Bilt when the store order fails", async () => {
    await whole("bilt");
    bilt.sessions.get("s1")!.status = "COMPLETED";
    await s.order(DEMO_USER_ID, TONIGHT);
    a.checkout.placeOrder = async () => ({ session_id: "x", status: "failed" });
    await close();
    expect(bilt.refunds).toEqual(["s1"]);
    expect(await share()).toMatchObject({ state: "REFUNDED", refunded_cents: 2446 });
  });

  it("refunds when the cart doesn't reach its minimum", async () => {
    const o = await s.schedule(DEMO_USER_ID, "2026-12-14T18:30", { method: "bilt" });
    const id = o.pod.pod_id;
    bilt.sessions.get("s1")!.status = "COMPLETED";
    expect((await s.order(DEMO_USER_ID, id)).share.state).toBe("HELD");
    expect((await a.store.getPod(DEMO_BUILDING.hash, id))!.minimum_cents).toBeGreaterThan(2446);
    await close(id);
    expect((await share(id)).state).toBe("REFUNDED");
    expect(bilt.refunds).toEqual(["s1"]);
  });

  it("goes ahead without someone who never paid, and refunds them if they pay late", async () => {
    await whole("bilt");
    let waits = 0;
    await close(TONIGHT, () => {
      // Past the 15-minute window the member is out; the payment lands after that.
      if (++waits === 4) bilt.sessions.get("s1")!.status = "COMPLETED";
    });
    expect((await share()).state).toBe("REFUNDED");
    expect(bilt.refunds).toEqual(["s1"]);
  });

  it("switching to card after leaving Bilt's page charges once, and returns a late Bilt payment", async () => {
    await whole("bilt");
    const o = await whole("card");
    expect(o.share).toMatchObject({ state: "HELD", paid_with: "card" });
    bilt.sessions.get("s1")!.status = "COMPLETED"; // the old tab
    await close();
    expect((await share()).state).toBe("CHARGED");
    expect(bilt.refunds).toEqual(["s1"]);
  });

  it("won't take a second payment when the first one did go through", async () => {
    await whole("bilt");
    bilt.sessions.get("s1")!.status = "COMPLETED";
    await expect(whole("card")).rejects.toMatchObject({ code: "already_joined" });
    expect((await share()).state).toBe("HELD");
  });

  it("an unfinished Bilt page for one order can't become a second order", async () => {
    const solo = await s.checkoutAlone(DEMO_USER_ID, { method: "bilt" });
    await whole("card");
    bilt.sessions.get("s1")!.status = "COMPLETED";
    await s.order(DEMO_USER_ID, solo.pod.pod_id);
    await close(solo.pod.pod_id);
    expect((await a.store.getPod(DEMO_BUILDING.hash, solo.pod.pod_id))!.status).toBe("CANCELED");
    expect(bilt.refunds).toEqual(["s1"]);
  });

  it("starts over when Bilt won't reopen a page, and card still works when Bilt is down", async () => {
    await whole("bilt");
    bilt.sessions.get("s1")!.opened = true;
    expect(await s.biltPayUrl(DEMO_USER_ID, TONIGHT)).toBeNull();
    expect((await share()).state).toBe("RETRY");
    await whole("bilt");
    expect(bilt.sessions.size).toBe(2);
    bilt.down = true;
    expect((await whole("card")).share.state).toBe("HELD");
  });

  it("maps Bilt's statuses, and never treats an unknown one as paid or failed", () => {
    expect(
      ["OPEN", "COMPLETED", "CAPTURED", "CANCELLED", "EXPIRED", "FAILED", "REVERSED", "NEW_THING"].map(statusFrom),
    ).toEqual(["requires_action", "paid", "paid", "failed", "failed", "failed", "refunded", "pending"]);
  });

  it("refuses to start without keys, or pointed anywhere but staging", async () => {
    await expect(createAdapters(loadConfig({ BILT_CHECKOUT_MODE: "live" }))).rejects.toThrow(/CLIENT_ID/);
    for (const url of ["BILT_CHECKOUT_BASE_URL", "BILT_CHECKOUT_TOKEN_URL", "BILT_CHECKOUT_PAGE_URL"])
      await expect(
        createAdapters(loadConfig({ ...LIVE, [url]: "https://partnerapi.biltrewards.com/x" })),
      ).rejects.toThrow(/staging/);
  });
});

describe("when Bilt is offered", () => {
  it("is simulated on local data, and off while AWS closes the carts", async () => {
    const mock = await createAdapters(loadConfig({}));
    expect((await createService(mock, null).paymentConfig(DEMO_USER_ID)).bilt).toBe("mock");
    expect((await s.paymentConfig(DEMO_USER_ID)).bilt).toBe("live");
    const aws = createService(
      { ...a, closer: { schedule: async () => {}, closeNow: async () => {} } } as Adapters,
      null,
    );
    expect((await aws.paymentConfig(DEMO_USER_ID)).bilt).toBeNull();
    await expect(aws.makeWhole(DEMO_USER_ID, TONIGHT, { method: "bilt" })).rejects.toMatchObject({
      code: "not_available",
    });
  });

  it("the simulated version runs the whole way through", async () => {
    a = await createAdapters(loadConfig({}));
    s = createService(a, null);
    await whole("bilt");
    expect(await s.biltPayUrl(DEMO_USER_ID, TONIGHT)).toBe(`/orders/${TONIGHT}`);
    expect((await s.order(DEMO_USER_ID, TONIGHT)).share.state).toBe("HELD");
    await runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id: TONIGHT, force: true }, async () => {});
    expect((await share()).state).toBe("CHARGED");
  });
});
