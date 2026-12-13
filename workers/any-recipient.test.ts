import nodemailer, { type SendMailOptions } from "nodemailer";
import { describe, expect, it } from "vitest";
import { createApp } from "../netlify/server/app.ts";
import { createService } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, SmtpMailer, type MockMailer } from "../packages/adapters/src/index.ts";
import { DEMO_USER_ID } from "../packages/core/src/index.ts";

describe("emails to anyone who signs in", () => {
  it("sends over SMTP to any address, with the logo inline", async () => {
    const sent: { message: string }[] = [];
    const t = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const send = t.sendMail.bind(t);
    t.sendMail = (async (m: SendMailOptions) => {
      const r = await send(m);
      sent.push({ message: String(r.message) });
      return r;
    }) as typeof t.sendMail;
    const m = new SmtpMailer({ host: "x", port: 465, from: "Pod <pod@gmail.com>", transport: t });
    await m.send({ to: "anyone@example.org", subject: "Hi", html: '<img src="cid:pod-logo"> hello', text: "hello" });
    expect(sent[0]!.message).toContain("To: anyone@example.org");
    expect(sent[0]!.message).toContain("From: Pod <pod@gmail.com>");
    expect(sent[0]!.message).toMatch(/Content-ID: <pod-logo>/i);
    expect(() => new SmtpMailer({ host: "x", port: 465, from: "x" })).toThrow(/SMTP_USER and SMTP_PASS/);
  });

  it("uses the email the member gives Pod for their receipts", async () => {
    const a = await createAdapters(loadConfig({}));
    const app = createApp(async () => a);
    const r = await app.request("/api/me/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "  Neighbor@Example.org " }),
    });
    expect(r.status).toBe(200);
    expect((await (await app.request("/api/home")).json()).email).toBe("neighbor@example.org");
    const bad = await app.request("/api/me/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "not an email" }),
    });
    expect(bad.status).toBe(400);
    const s = createService(a, null);
    const { best_match } = await s.matches(DEMO_USER_ID);
    await s.makeWhole(DEMO_USER_ID, best_match!.pod_id);
    expect((a.mailer as MockMailer).sent.map((e) => e.to)).toEqual(["neighbor@example.org"]);
  });

  it("lets a visitor on the public demo save their email too", async () => {
    const a = await createAdapters(loadConfig({}));
    const me = (await a.store.getMember(DEMO_USER_ID))!;
    await a.store.putMember({ ...me, user_id: "guest-1", demo: true, email: undefined });
    expect(await createService(a, null).setEmail("guest-1", "Visitor@example.org")).toEqual({
      email: "visitor@example.org",
    });
  });

  it("asks Bilt only for what Bilt allows", () => expect(loadConfig({}).BILT_OAUTH_SCOPE).toBe("openid"));
});
