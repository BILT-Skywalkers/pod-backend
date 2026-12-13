import { CreateTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DEMO_BUILDING, DEMO_USER_ID, demoData, neighborCarts, type Share } from "@pod/core";
import { describe, expect, it } from "vitest";
import {
  ConflictError,
  DynamoStore,
  MemoryStore,
  MockBiltCheckout,
  MockLlm,
  MockWhop,
  createAdapters,
  loadConfig,
  type Store,
} from "../src/index.ts";

const share = (user_id: string, subtotal_cents: number): Share => ({
  share_id: `shr_${user_id}`,
  pod_id: "pod_42",
  building_hash: DEMO_BUILDING.hash,
  user_id,
  lines: [],
  subtotal_cents,
  fee_cents: 200,
  pay_cents: subtotal_cents + 200,
  saved_cents: 599,
  state: "OPEN",
  payment_id: null,
  retry_until: null,
  refunded_cents: 0,
  joined_at: "2026-12-12T17:00:00-05:00",
  demo: true,
});

function contract(name: string, make: () => Promise<Store>) {
  describe(name, () => {
    it("seeds twice without duplicating anything", async () => {
      const s = await make();
      await s.seed(demoData(), 5);
      expect((await s.listPods(DEMO_BUILDING.hash)).map((p) => p.total_cents).sort((a, b) => a - b)).toEqual([
        798, 1800, 6420,
      ]);
      expect((await s.listCart(DEMO_USER_ID)).map((l) => l.product_id)).toEqual([
        "oat-milk",
        "bananas",
        "large-eggs",
        "coffee-beans",
      ]);
      expect(await s.listLedger(DEMO_USER_ID)).toHaveLength(5);
      expect((await s.listProducts()).length).toBeGreaterThanOrEqual(150);
      expect(await s.getClockOffset()).toBe(5);
    });
    it("keeps the total right when 12 neighbors are held at once", async () => {
      const s = await make();
      const shares = Array.from({ length: 12 }, (_, i) => share(`u${i}`, 100 + i));
      await Promise.all(shares.map((x) => s.createShare(x)));
      let left = shares;
      for (let n = 0; left.length && n < 20; n++) {
        const r = await Promise.allSettled(left.map((x) => s.holdShare(x, `pay_${x.user_id}`)));
        left = left.filter((_, i) => r[i]!.status === "rejected");
      }
      expect((await s.getPod(DEMO_BUILDING.hash, "pod_42"))!.total_cents).toBe(
        1800 + shares.reduce((a, x) => a + x.subtotal_cents, 0),
      );
    });
    it("counts a share once, and takes it back out on release", async () => {
      const s = await make();
      await s.createShare(share("a", 2246));
      await expect(s.holdShare({ ...share("a", 0), share_id: "stale" }, "pay_old")).rejects.toBeInstanceOf(
        ConflictError,
      );
      await s.holdShare(share("a", 0), "pay_a");
      await expect(s.createShare(share("a", 2246))).rejects.toBeInstanceOf(ConflictError);
      await expect(s.holdShare(share("a", 0), "pay_a")).rejects.toBeInstanceOf(ConflictError);
      expect((await s.getPod(DEMO_BUILDING.hash, "pod_42"))!.total_cents).toBe(4046);
      await s.releaseShare(share("a", 0), "RELEASED");
      expect((await s.getPod(DEMO_BUILDING.hash, "pod_42"))!.total_cents).toBe(1800);
    });
    it("lets a card retry in while locked, and nobody once charging starts", async () => {
      const s = await make();
      const pod = { building_hash: DEMO_BUILDING.hash, pod_id: "pod_42" };
      await s.createShare({ ...share("late", 500), retry_until: "2026-12-12T19:15:00-05:00" });
      await s.createShare({ ...share("later", 500), retry_until: "2026-12-12T19:15:00-05:00" });
      await s.setPodStatus(pod, ["OPEN"], "LOCKED", "run_1");
      await s.holdShare(share("late", 0), "pay_late");
      expect((await s.getPod(pod.building_hash, pod.pod_id))!.total_cents).toBe(2300);
      await expect(s.setPodStatus(pod, ["LOCKED"], "CHARGING", "run_2")).rejects.toBeInstanceOf(ConflictError);
      await s.setPodStatus(pod, ["LOCKED"], "CHARGING", "run_1");
      await expect(s.holdShare(share("later", 0), "pay_later")).rejects.toBeInstanceOf(ConflictError);
      expect((await s.getPod(pod.building_hash, pod.pod_id))!).toMatchObject({ status: "CHARGING", run_id: "run_1" });
    });
    it("keeps orders, building totals and ledger entries", async () => {
      const s = await make();
      const o = {
        pod_id: "pod_42",
        run_id: "r",
        attempt: 1,
        session_id: "x",
        status: "pending",
        placed_at: "t",
      } as const;
      await s.putOrder(o);
      expect(await s.getOrder("pod_42")).toEqual(o);
      await s.addBuildingStats(DEMO_BUILDING.hash, "2026-12", 599);
      expect(await s.getBuildingStats(DEMO_BUILDING.hash, "2026-12")).toMatchObject({ saved_cents: 128999, carts: 24 });
      await s.addBuildingStats(DEMO_BUILDING.hash, "2027-01", 100);
      expect(await s.getBuildingStats(DEMO_BUILDING.hash, "2027-01")).toMatchObject({ saved_cents: 100, carts: 1 });
      const [last] = await s.listLedger(DEMO_USER_ID);
      await s.deleteLedger(DEMO_USER_ID, last!.at);
      expect(await s.listLedger(DEMO_USER_ID)).toHaveLength(4);
      await s.seed(demoData(), 0);
      expect(await s.getOrder("pod_42")).toBeNull();
    });
    it("refuses new holds once the pod locks", async () => {
      const s = await make();
      await s.createShare(share("a", 500));
      const pod = { building_hash: DEMO_BUILDING.hash, pod_id: "pod_42" };
      await s.setPodStatus(pod, ["OPEN"], "LOCKED");
      await expect(s.setPodStatus(pod, ["OPEN"], "LOCKED")).rejects.toBeInstanceOf(ConflictError);
      await expect(s.holdShare(share("a", 0), "pay")).rejects.toBeInstanceOf(ConflictError);
    });
    it("brings an open cart's closing forward, and never back", async () => {
      const s = await make();
      await s.seed(demoData(), 0);
      const pod = { building_hash: DEMO_BUILDING.hash, pod_id: "pod_42" }; // closes 7:00 PM
      const at = (t: string) => new Date(`2026-12-12T${t}:00-05:00`);
      expect(await s.closeSooner(pod, at("18:00"))).toBe(true);
      expect(await s.closeSooner(pod, at("18:30"))).toBe(false);
      expect((await s.getPod(pod.building_hash, pod.pod_id))!.closes_at).toBe("2026-12-12T23:00:00.000Z");
      await s.setPodStatus(pod, ["OPEN"], "LOCKED", "run");
      expect(await s.closeSooner(pod, at("17:30"))).toBe(false);
    });
    it("patches a declined share into RETRY", async () => {
      const s = await make();
      await s.createShare(share("a", 500));
      await s.setShareState(share("a", 0), ["OPEN"], "RETRY", { retry_until: "2026-12-12T17:15:00-05:00" });
      expect(await s.getShare("pod_42", "a")).toMatchObject({
        state: "RETRY",
        retry_until: "2026-12-12T17:15:00-05:00",
      });
    });
    it("claims each webhook event once", async () => {
      const s = await make();
      expect([await s.claimEvent("evt_1"), await s.claimEvent("evt_1"), await s.claimEvent("evt_2")]).toEqual([
        true,
        false,
        true,
      ]);
    });
    it("saves a property list only if nobody else changed it first", async () => {
      const s = await make();
      expect(await s.getProperties("n")).toEqual({ known: [], version: 0 });
      await s.putProperties("n", { known: [{ property_id: "p1" }], version: 0 });
      await expect(s.putProperties("n", { known: [], version: 0 })).rejects.toBeInstanceOf(ConflictError);
      await s.putProperties("n", { known: [{ property_id: "p1", place_ref: "x" }], version: 1 });
      expect(await s.getProperties("n")).toEqual({ known: [{ property_id: "p1", place_ref: "x" }], version: 2 });
    });
  });
}
contract("MemoryStore", async () => {
  const s = new MemoryStore();
  await s.seed(demoData(), 0);
  return s;
});

const endpoint = process.env.TEST_DDB_ENDPOINT;
if (endpoint) {
  const credentials = { accessKeyId: "local", secretAccessKey: "local" };
  const admin = new DynamoDBClient({ region: "us-east-1", endpoint, credentials });
  contract("DynamoStore", async () => {
    const table = `t-${crypto.randomUUID()}`;
    await admin.send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: "PAY_PER_REQUEST",
        KeySchema: [
          { AttributeName: "PK", KeyType: "HASH" },
          { AttributeName: "SK", KeyType: "RANGE" },
        ],
        AttributeDefinitions: [
          { AttributeName: "PK", AttributeType: "S" },
          { AttributeName: "SK", AttributeType: "S" },
        ],
      }),
    );
    const s = new DynamoStore({ table, region: "us-east-1", endpoint, credentials });
    await s.seed(demoData(), 0);
    return s;
  });

  it("resets the sample carts in a real building, and what its members did there", async () => {
    const table = `t-${crypto.randomUUID()}`;
    await admin.send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: "PAY_PER_REQUEST",
        KeySchema: [
          { AttributeName: "PK", KeyType: "HASH" },
          { AttributeName: "SK", KeyType: "RANGE" },
        ],
        AttributeDefinitions: [
          { AttributeName: "PK", AttributeType: "S" },
          { AttributeName: "SK", AttributeType: "S" },
        ],
      }),
    );
    const s = new DynamoStore({ table, region: "us-east-1", endpoint, credentials });
    await s.seed(demoData(), 0);
    expect(await s.realBuildings()).toEqual([]);
    const b = { hash: "bldg_0123456789abcdef", name: "Real Place" };
    await s.addRealBuilding(b);
    const carts = neighborCarts(b);
    for (const p of carts.pods) await s.createPod(p);
    for (const x of carts.shares) await s.createShare(x);
    const mine = { ...share("bilt-me", 500), pod_id: carts.pods[0]!.pod_id, building_hash: b.hash, demo: false };
    await s.createShare(mine);
    await s.holdShare(mine, "pay");
    const line = { qty: 1, unit_price_cents: 1, state: "active", added_by: "member", added_at: "x" } as const;
    await s.putCartLine("bilt-me", { product_id: "bananas", ...line });
    expect(await s.realBuildings()).toEqual([b]);
    await s.resetBuilding(b.hash, carts);
    expect((await s.getPod(b.hash, mine.pod_id))!.total_cents).toBe(1800);
    expect(await s.getShare(mine.pod_id, "bilt-me")).toBeNull();
    expect(await s.listCart("bilt-me")).toEqual([]);
    expect(await s.listPods(DEMO_BUILDING.hash)).toHaveLength(3);
  });
}

describe("mocks", () => {
  it("holds, captures, and refunds in parts but never past the total", async () => {
    const w = new MockWhop();
    const h = await w.createHold({ share_id: "s", pod_id: "p", amount_cents: 2446, idempotency_key: "k" });
    expect(await w.createHold({ share_id: "s", pod_id: "p", amount_cents: 2446, idempotency_key: "k" })).toEqual(h);
    await expect(w.refund(h.payment_id, 100, "r0")).rejects.toThrow();
    await w.capture(h.payment_id, "c");
    await w.refund(h.payment_id, 446, "r1");
    await w.refund(h.payment_id, 446, "r1");
    await expect(w.refund(h.payment_id, 2001, "r2")).rejects.toThrow();
    expect((await w.refund(h.payment_id, "full", "r3")).status).toBe("refunded");
  });
  it("declines, and fails Bilt orders on request", async () => {
    expect(
      (
        await new MockWhop().createHold({
          share_id: "s",
          pod_id: "p",
          amount_cents: 1,
          confirmation_token: "decline",
          idempotency_key: "k",
        })
      ).status,
    ).toBe("failed");
    const b = new MockBiltCheckout(1);
    expect([
      (await b.placeOrder({ idempotency_key: "1" })).status,
      (await b.placeOrder({ idempotency_key: "2" })).status,
    ]).toEqual(["failed", "confirmed"]);
  });
  it("plans the demo prompt", async () => {
    expect((await new MockLlm().plan("we're out of eggs and milk, need bread")).items.map((i) => i.query)).toEqual([
      "eggs",
      "milk",
      "bread",
    ]);
  });
  it("refuses live modes that aren't built, instead of silently mocking", async () => {
    await expect(createAdapters(loadConfig({ WHOP_MODE: "live" }))).rejects.toThrow(/WHOP_MODE/);
  });
});
