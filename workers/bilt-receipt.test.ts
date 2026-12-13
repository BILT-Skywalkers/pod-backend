import { describe, expect, it } from "vitest";
import { createService } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, type MockMailer } from "../packages/adapters/src/index.ts";
import { DEMO_USER_ID } from "../packages/core/src/index.ts";

async function setup() {
  const a = await createAdapters(loadConfig({ EMAIL_TO_OVERRIDE: "rhea@example.com" }));
  const s = createService(a, null);
  const sent = (a.mailer as MockMailer).sent;
  return { a, s, sent };
}

describe("payment emails", () => {
  it("emails a receipt as soon as Bilt confirms the payment, once", async () => {
    const { s, sent } = await setup();
    const { best_match } = await s.matches(DEMO_USER_ID);
    await s.makeWhole(DEMO_USER_ID, best_match!.pod_id, { method: "bilt" });
    expect(sent).toHaveLength(0); // not paid yet: nothing sent
    await s.biltPayUrl(DEMO_USER_ID, best_match!.pod_id); // the member pays on Bilt's page (practice mode)
    await s.order(DEMO_USER_ID, best_match!.pod_id); // Pod sees Bilt's answer
    await s.order(DEMO_USER_ID, best_match!.pod_id); // looking again doesn't send a second one
    expect(sent).toHaveLength(1);
    const e = sent[0]!;
    expect(e.to).toBe("rhea@example.com");
    expect(e.subject).toBe(`Payment received: $${(best_match!.you_pay_cents / 100).toFixed(2)} with Bilt`);
    expect(e.text).toContain("Paid with Bilt:");
    expect(e.text).toContain("We'll email you when the building's order is placed.");
    expect(e.text).toContain("1 × Bananas  $1.99");
  });

  it("a card through Whop gets a 'card hold placed' email, once", async () => {
    const { s, sent } = await setup();
    const { best_match } = await s.matches(DEMO_USER_ID);
    await s.makeWhole(DEMO_USER_ID, best_match!.pod_id);
    await s.order(DEMO_USER_ID, best_match!.pod_id);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe(`Card hold placed: $${(best_match!.you_pay_cents / 100).toFixed(2)}`);
    expect(sent[0]!.text).toContain("You're only charged if the order goes ahead");
    expect(sent[0]!.text).toContain("Held on your card:");
    expect(sent[0]!.text).not.toContain("Bilt");
  });
});

describe("when Bilt doesn't share the email", () => {
  it("a signed-in member gets no email at all (no fallback address)", async () => {
    const a = await createAdapters(loadConfig({ EMAIL_TO_OVERRIDE: "rhea@example.com" }));
    const s = createService(a, null);
    const me = (await a.store.getMember(DEMO_USER_ID))!;
    await a.store.putMember({ ...me, user_id: "bilt-real", demo: false, email: undefined });
    for (const l of await a.store.listCart(DEMO_USER_ID)) await a.store.putCartLine("bilt-real", l);
    const { best_match } = await s.matches("bilt-real");
    await s.makeWhole("bilt-real", best_match!.pod_id);
    expect((a.mailer as MockMailer).sent).toHaveLength(0);
  });

  it("goes to the member's own Bilt email when Bilt shares it", async () => {
    const a = await createAdapters(loadConfig({}));
    const s = createService(a, null);
    const me = (await a.store.getMember(DEMO_USER_ID))!;
    await a.store.putMember({ ...me, user_id: "bilt-real", demo: false, email: "member@bilt-account.com" });
    for (const l of await a.store.listCart(DEMO_USER_ID)) await a.store.putCartLine("bilt-real", l);
    const { best_match } = await s.matches("bilt-real");
    await s.makeWhole("bilt-real", best_match!.pod_id);
    expect((a.mailer as MockMailer).sent.map((e) => e.to)).toEqual(["member@bilt-account.com"]);
  });
});
