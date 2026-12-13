import { afterEach, describe, expect, it, vi } from "vitest";
import { createService } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, ResendMailer, type MockMailer } from "../packages/adapters/src/index.ts";
import { DEMO_BUILDING, DEMO_USER_ID, brandLine } from "../packages/core/src/index.ts";
import { runLifecycle } from "./lifecycle.ts";

afterEach(() => vi.unstubAllGlobals());

async function closeTonight(env: Record<string, string> = {}) {
  const a = await createAdapters(loadConfig(env));
  const s = createService(a, null);
  await s.makeWhole(DEMO_USER_ID, "pod_42");
  await runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id: "pod_42", force: true }, async () => {});
  // Only the order emails; joining also sends a payment email, tested in bilt-receipt.test.ts.
  return { a, sent: (a.mailer as MockMailer).sent.filter((e) => e.subject.includes("order is confirmed")) };
}

describe("order confirmation email", () => {
  it("goes to the member once Bilt confirms, with only their own order in it", async () => {
    const { sent } = await closeTonight({ EMAIL_TO_OVERRIDE: "rhea@example.com" });
    expect(sent).toHaveLength(1); // sample neighbors have no address, so nobody else is mailed
    const e = sent[0]!;
    expect(e.to).toBe("rhea@example.com");
    expect(e.subject).toBe("Your Pod order is confirmed: bag 3, Tonight, 8 to 9 PM");
    expect(e.text).toContain("1 × Bananas  $1.99");
    expect(e.text).toContain("Paid with your card: $24.46");
    expect(e.text).toContain("You saved $5.99");
    expect(e.text).toContain("package room, lobby");
    expect(e.html).toContain("bag 3");
    expect(e.text + e.html).not.toContain("Bilt Checkout");
    expect(e.html).not.toContain("Demo Neighbor");
  });

  it("isn't sent to anyone without an address", async () => {
    expect((await closeTonight()).sent).toHaveLength(0);
  });

  it("goes to the email Bilt shared at sign-in", async () => {
    const a = await createAdapters(loadConfig({}));
    const me = (await a.store.getMember(DEMO_USER_ID))!;
    await a.store.putMember({ ...me, email: "me@nyu.edu" });
    const s = createService(a, null);
    await s.makeWhole(DEMO_USER_ID, "pod_42");
    await runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id: "pod_42", force: true }, async () => {});
    expect((a.mailer as MockMailer).sent.map((e) => e.to)).toEqual(["me@nyu.edu", "me@nyu.edu"]); // hold, then order
  });

  it("goes to the address typed when paying, for a brand's bag too, and no screen ever gets it", async () => {
    const a = await createAdapters(loadConfig({}));
    const s = createService(a, null);
    const at = new Date().toISOString();
    const option = { id: "T-S", label: "S", price_cents: 4800, in_stock: true, image_url: "https://x.test/a.jpg" };
    const source_url = "https://www.buckmason.com/products/tee";
    const tee = { store: "buck-mason" as const, name: "Slub Tee", image_url: option.image_url, options: [option] };
    const line = brandLine({ ...tee, source_url, fetched_at: at }, option, {
      state: "active",
      added_by: "member",
      added_at: at,
    });
    await a.store.putCartLine(DEMO_USER_ID, line);
    const o = await s.checkoutAlone(DEMO_USER_ID, { receipt_email: "typed@example.com" }, "buck-mason");
    await runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id: o.pod.pod_id, force: true }, async () => {});
    const [held, e] = (a.mailer as MockMailer).sent;
    // The payment email comes first, to the same address, and doesn't call a brand's bag groceries.
    expect(held).toMatchObject({ to: "typed@example.com", subject: expect.stringContaining("Card hold placed") });
    expect(held!.text).toContain("Buck Mason items: $48.00");
    expect(held!.text).not.toMatch(/groceries/i);
    expect((await s.cart(DEMO_USER_ID)).brand_lines).toEqual([]); // bought, so out of the bag
    expect(e).toMatchObject({ to: "typed@example.com", subject: "Your Buck Mason order is placed" });
    expect(e!.text).toContain("1 × Slub Tee, S  $48.00");
    expect(e!.text).toContain("nothing ships");
    expect(e!.text).not.toMatch(/groceries|bag 1|Delivery/i);
    expect(JSON.stringify([await s.order(DEMO_USER_ID, o.pod.pod_id), await s.myPods(DEMO_USER_ID)])).not.toContain(
      "typed@",
    );
  });

  it("a failing email never stops the order", async () => {
    const a = await createAdapters(loadConfig({ EMAIL_TO_OVERRIDE: "x@example.com" }));
    a.mailer.send = async () => {
      throw new Error("mail down");
    };
    const s = createService(a, null);
    await s.makeWhole(DEMO_USER_ID, "pod_42");
    await runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id: "pod_42", force: true }, async () => {});
    expect((await a.store.getPod(DEMO_BUILDING.hash, "pod_42"))!.status).toBe("CONFIRMED");
  });

  it("sends through Resend's API, redirected to the test inbox", async () => {
    const fetch = vi.fn(async () => Response.json({ id: "e1" }));
    vi.stubGlobal("fetch", fetch);
    const m = new ResendMailer({ apiKey: "re_test", from: "Pod <onboarding@resend.dev>", toOverride: "me@nyu.edu" });
    await m.send({ to: "neighbor@example.com", subject: "S", html: "<b>h</b>", text: "t" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_test");
    expect(JSON.parse(String(init.body))).toEqual({
      from: "Pod <onboarding@resend.dev>",
      to: ["me@nyu.edu"],
      subject: "S",
      html: "<b>h</b>",
      text: "t",
    });
    expect(() => new ResendMailer({ from: "x" })).toThrow(/RESEND_API_KEY/);
    // A real Pod email carries the logo as an inline image the HTML points to.
    await m.send({ to: "a@b.co", subject: "S", html: '<img src="cid:pod-logo">', text: "t" });
    const sent = JSON.parse(String((fetch.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(sent.attachments).toEqual([
      expect.objectContaining({ filename: "pod-logo.png", content_id: "pod-logo", content_type: "image/png" }),
    ]);
    expect(sent.attachments[0].content.length).toBeGreaterThan(1000);
  });
});
