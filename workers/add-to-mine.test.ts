import { describe, expect, it } from "vitest";
import { createApp } from "../netlify/server/app.ts";

const env = { DATA_MODE: "mock", BILT_MODE: "mock", BILT_CHECKOUT_MODE: "mock", WHOP_MODE: "mock", EMAIL_MODE: "mock" };
Object.assign(process.env, env);

async function session() {
  const app = createApp();
  let cookie = "";
  const call = async (path: string, method = "GET", body?: unknown) => {
    const r = await app.request(path, {
      method,
      headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    const sc = r.headers.get("set-cookie");
    if (sc)
      cookie = sc
        .split(/,(?=\s*\w+=)/)
        .map((s) => s.split(";")[0])
        .join("; ");
    return { status: r.status, body: (await r.json().catch(() => null)) as any };
  };
  await call("/api/auth/bilt/start");
  return call;
}

describe("Add to this cart", () => {
  it("puts new items into the cart the member is already in, with one new hold for everything", async () => {
    const call = await session();
    const m0 = (await call("/api/cart/matches")).body;
    const pod_id = m0.best_match.pod_id;
    const first = (await call("/api/cart/make-whole", "POST", { pod_id, method: "card" })).body;
    expect(first.share.state).toBe("HELD");
    const podBefore = first.pod.total_cents;

    await call("/api/cart/items", "POST", { product_id: "bananas", qty: 2 });
    const m1 = (await call("/api/cart/matches")).body;
    const mine = m1.yours.find((y: any) => y.pod_id === pod_id);
    expect(mine.add).toBeTruthy();
    expect(m1.best_match).not.toBeNull(); // the server still lists others; the screen shows your cart first

    const added = await call("/api/cart/add-to-mine", "POST", { pod_id, method: "card" });
    expect(added.status).toBe(200);
    const o = added.body;
    expect(o.pod.pod_id).toBe(pod_id);
    expect(o.share.state).toBe("HELD");
    expect(o.share.pay_cents).toBe(mine.add.pay_cents);
    const bananas = o.share.lines.find((l: any) => l.product_id === "bananas");
    expect(bananas.qty).toBe((first.share.lines.find((l: any) => l.product_id === "bananas")?.qty ?? 0) + 2);
    // The cart total grows by the new items only: the old part was taken out before the new hold.
    expect(o.pod.total_cents).toBe(podBefore + 2 * 199);
    expect((await call("/api/cart")).body.lines).toHaveLength(0);
    expect((await call("/api/pods/mine")).body.pods.filter((p: any) => p.pod.pod_id === pod_id)).toHaveLength(1);
  });

  it("charges exactly what the button showed, also when the bigger order earns free delivery", async () => {
    const call = await session();
    const pod_id = "pod_43"; // already past the minimum, close to free delivery
    await call("/api/cart/items", "POST", { product_id: "bananas", qty: 2 });
    // The sample cart starts with other items; keep only bananas so the first share is small.
    for (const l of (await call("/api/cart")).body.lines)
      if (l.product_id !== "bananas") await call(`/api/cart/items/${l.product_id}`, "DELETE");
    expect((await call("/api/cart/make-whole", "POST", { pod_id, method: "card" })).status).toBe(200);
    await call("/api/cart/items", "POST", { product_id: "oat-milk", qty: 1 });
    const mine = (await call("/api/cart/matches")).body.yours.find((y: any) => y.pod_id === pod_id);
    const o = (await call("/api/cart/add-to-mine", "POST", { pod_id, method: "card" })).body;
    expect(o.share.pay_cents).toBe(mine.add.pay_cents);
  });

  it("won't change a Bilt payment", async () => {
    const call = await session();
    const pod_id = (await call("/api/cart/matches")).body.best_match.pod_id;
    await call("/api/cart/make-whole", "POST", { pod_id, method: "bilt" });
    await call("/api/cart/items", "POST", { product_id: "bananas", qty: 1 });
    const r = await call("/api/cart/add-to-mine", "POST", { pod_id, method: "card" });
    expect(r.status).toBe(409);
  });
});
