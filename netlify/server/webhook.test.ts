import { createHmac } from "node:crypto";
import { createAdapters, loadConfig } from "../../packages/adapters/src/index.ts";
import { DEMO_USER_ID } from "../../packages/core/src/index.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { handleWhopWebhook } from "./webhook.ts";

const key = `ws_${"ab".repeat(32)}`;
let a: Awaited<ReturnType<typeof createAdapters>>;
let body: string;

function signed(raw: string, id = "msg_1", secret = key) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", secret).update(`${id}.${ts}.${raw}`).digest("base64");
  return new Request("https://pod.test/webhooks/whop", {
    method: "POST",
    body: raw,
    headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` },
  });
}
const total = async () => (await a.store.getPod("bldg_demo_riverside", "pod_42"))!.total_cents;

beforeEach(async () => {
  a = await createAdapters(loadConfig({ WHOP_WEBHOOK_SECRET: key }));
  vi.spyOn(a.whop, "createHold").mockResolvedValue({
    payment_id: "pay_x",
    status: "requires_action",
    client_secret: "cs",
    amount_cents: 2446,
  });
  const status = vi.spyOn(a.whop, "getStatus").mockResolvedValue("requires_action");
  await createApp(async () => a).request("/api/cart/make-whole", {
    method: "POST",
    body: JSON.stringify({ pod_id: "pod_42" }),
  });
  const s = (await a.store.getShare("pod_42", DEMO_USER_ID))!;
  expect(s.state).toBe("OPEN");
  body = JSON.stringify({
    type: "payment.authorized",
    data: { id: "pay_x", metadata: { pod_id: "pod_42", share_id: s.share_id } },
  });
  status.mockResolvedValue("authorized");
});

it("rejects a wrong key or a changed body, and changes nothing", async () => {
  expect((await handleWhopWebhook(signed(body, "msg_1", `ws_${"cd".repeat(32)}`), a)).status).toBe(401);
  const good = signed(body);
  expect(
    (await handleWhopWebhook(new Request(good, { body: body.replace("pay_x", "pay_y"), method: "POST" }), a)).status,
  ).toBe(401);
  expect(await total()).toBe(1800);
});
it("holds the share once, however often the event arrives", async () => {
  expect(await (await handleWhopWebhook(signed(body), a)).text()).toBe("handled");
  expect(await (await handleWhopWebhook(signed(body), a)).text()).toBe("already handled");
  expect(await (await handleWhopWebhook(signed(body, "msg_2"), a)).text()).toBe("handled");
  expect(await total()).toBe(4046);
});
it("lets Whop retry when handling fails", async () => {
  vi.spyOn(a.whop, "getStatus").mockRejectedValueOnce(new Error("down"));
  expect((await handleWhopWebhook(signed(body), a)).status).toBe(500);
  expect((await handleWhopWebhook(signed(body), a)).status).toBe(200);
  expect(await total()).toBe(4046);
});
it("ignores payments that aren't ours", async () => {
  expect(
    await (
      await handleWhopWebhook(
        signed(JSON.stringify({ type: "payment.authorized", data: { id: "pay_z", metadata: null } })),
        a,
      )
    ).text(),
  ).toBe("ignored");
});
