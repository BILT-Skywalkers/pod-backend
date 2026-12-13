/**
 * Order emails. Live sends through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email);
 * mock keeps them in memory and prints a one-line note, so the flow can be shown without a key.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { POD_LOGO_PNG_BASE64 } from "./logo.ts";
export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
}
/** Images the HTML shows with src="cid:…", sent as inline attachments (Resend's content_id). */
const INLINE = [
  { filename: "pod-logo.png", content: POD_LOGO_PNG_BASE64, content_id: "pod-logo", content_type: "image/png" },
];
export interface Mailer {
  readonly mode: "mock" | "live";
  send(e: Email): Promise<void>;
}

export class MockMailer implements Mailer {
  readonly mode = "mock" as const;
  sent: Email[] = [];
  async send(e: Email) {
    this.sent.push(e);
    console.log(`[email, not sent: EMAIL_MODE=mock] ${e.subject}`);
  }
}

export class ResendMailer implements Mailer {
  readonly mode = "live" as const;
  private key: string;
  private from: string;
  /** In testing, every email goes here instead, so nobody else gets mail from a demo. */
  private override?: string;
  constructor(o: { apiKey?: string; from: string; toOverride?: string }) {
    if (!o.apiKey) throw new Error("EMAIL_MODE=live needs RESEND_API_KEY");
    this.key = o.apiKey;
    this.from = o.from;
    this.override = o.toOverride;
  }
  async send(e: Email) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: this.from,
        to: [this.override || e.to],
        subject: e.subject,
        attachments: e.html.includes("cid:pod-logo") ? INLINE : undefined,
        html: e.html,
        text: e.text,
      }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }
}

/** Sends through any SMTP account (for example Gmail with an App Password), so any address can receive. */
export class SmtpMailer implements Mailer {
  readonly mode = "live" as const;
  private send_: (e: Email) => Promise<unknown>;
  constructor(o: {
    host: string;
    port: number;
    user?: string;
    pass?: string;
    from: string;
    toOverride?: string;
    /** Tests pass a nodemailer transport that doesn't send. */
    transport?: Transporter;
  }) {
    if (!o.transport && (!o.user || !o.pass)) throw new Error("EMAIL_PROVIDER=smtp needs SMTP_USER and SMTP_PASS");
    const t =
      o.transport ??
      nodemailer.createTransport({
        host: o.host,
        port: o.port,
        secure: o.port === 465,
        auth: { user: o.user!, pass: o.pass! },
      });
    this.send_ = (e) =>
      t.sendMail({
        from: o.from,
        to: o.toOverride || e.to,
        subject: e.subject,
        html: e.html,
        text: e.text,
        attachments: e.html.includes("cid:pod-logo")
          ? [
              {
                filename: "pod-logo.png",
                content: Buffer.from(POD_LOGO_PNG_BASE64, "base64"),
                cid: "pod-logo",
                contentType: "image/png",
              },
            ]
          : [],
      });
  }
  async send(e: Email) {
    await this.send_(e);
  }
}

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The confirmation each member gets once Bilt confirms the building order. Only their own items and amounts. */
export function orderConfirmedEmail(o: {
  to: string;
  name: string;
  window: string;
  dropoff: string;
  bag_no: number;
  items: { name: string; qty: number; unit_price_cents: number }[];
  subtotal_cents: number;
  fee_cents: number;
  tax_cents?: number;
  paid_cents: number;
  saved_cents: number;
  order_ref: string;
  shared: boolean;
  /** Set for a bag from a brand: no building bag to pick up, and the order itself is simulated. */
  brand?: string | null;
  paid_with: string;
}): Email {
  const first = o.name.split(" ")[0] || "there";
  const rows = o.items.map((i) => [`${i.qty} × ${i.name}`, usd(i.qty * i.unit_price_cents)] as const);
  const totals: (readonly [string, string])[] = [
    [o.brand ? "Items" : "Groceries", usd(o.subtotal_cents)],
    ...(o.brand ? [] : [[o.shared ? "Your part of the fees" : "Fees", usd(o.fee_cents)] as const]),
    ...((o.tax_cents ?? 0) > 0 ? [["Sales tax", usd(o.tax_cents!)] as const] : []),
    [`Paid with ${o.paid_with}`, usd(o.paid_cents)],
  ];
  const subject = o.brand
    ? `Your ${o.brand} order is placed`
    : `Your Pod order is confirmed: bag ${o.bag_no}, ${o.window}`;
  const title = o.brand ? `Your ${o.brand} order is placed` : "Your groceries are ordered";
  const where = o.brand
    ? "This is a demo order paid in test mode, so nothing ships."
    : `Look for bag ${o.bag_no} at the ${o.dropoff.toLowerCase()}.`;
  const text = [
    `Hi ${first},`,
    "",
    `${title}. ${where}`,
    ...(o.brand ? [] : [`Delivery: ${o.window}`]),
    "",
    ...rows.map(([a, b]) => `${a}  ${b}`),
    "",
    ...totals.map(([a, b]) => `${a}: ${b}`),
    ...(o.saved_cents > 0 ? [`You saved ${usd(o.saved_cents)} by ordering with your building.`] : []),
    "",
    `Order reference: ${o.order_ref}`,
  ].join("\n");
  const td = 'style="padding:6px 0;border-bottom:1px solid #eee"';
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:520px;margin:auto;color:#111">
<div style="background:#FFD60A;padding:8px 16px;border-radius:14px 14px 0 0"><img src="cid:pod-logo" alt="Pod" width="80" height="80" style="display:block;border:0"></div>
<div style="padding:24px;background:#fff;border:1px solid #eee;border-top:0;border-radius:0 0 14px 14px">
<h1 style="font-size:22px;margin:0 0 8px">${esc(title)}</h1>
<p style="margin:0 0 16px;color:#444">Hi ${esc(first)}, your payment is confirmed. ${esc(where)}</p>
${o.brand ? "" : `<p style="margin:0 0 16px"><b>Delivery:</b> ${esc(o.window)}</p>`}
<table style="width:100%;border-collapse:collapse;font-size:14px">
${rows.map(([a, b]) => `<tr><td ${td}>${esc(a)}</td><td ${td} align="right">${b}</td></tr>`).join("\n")}
${totals.map(([a, b], i) => `<tr><td style="padding:6px 0${i === totals.length - 1 ? ";font-weight:700" : ""}">${a}</td><td align="right" style="padding:6px 0${i === totals.length - 1 ? ";font-weight:700" : ""}">${b}</td></tr>`).join("\n")}
</table>
${o.saved_cents > 0 ? `<p style="margin:16px 0 0;color:#14804A;font-weight:600">You saved ${usd(o.saved_cents)} by ordering with your building.</p>` : ""}
<p style="margin:20px 0 0;font-size:12px;color:#888">Order reference ${esc(o.order_ref)}</p>
</div></div>`;
  return { to: o.to, subject, html, text };
}

/**
 * Sent the moment a member's payment counts. Pay with Bilt is charged right away (Bilt has no holds), so it's a
 * receipt; a card through Whop is only held, so it says so. The order email follows when the order goes through.
 */
export function paymentReceivedEmail(o: {
  to: string;
  name: string;
  window: string;
  items: { name: string; qty: number; unit_price_cents: number }[];
  subtotal_cents: number;
  fee_cents: number;
  tax_cents?: number;
  paid_cents: number;
  payment_ref: string;
  shared: boolean;
  /** The brand's name when this is a bag from one brand, not groceries. */
  brand?: string | null;
  method: "bilt" | "card";
}): Email {
  const first = o.name.split(" ")[0] || "there";
  const bilt = o.method === "bilt";
  const rows = o.items.map((i) => [`${i.qty} × ${i.name}`, usd(i.qty * i.unit_price_cents)] as const);
  const totals: (readonly [string, string])[] = [
    [o.brand ? `${o.brand} items` : "Groceries", usd(o.subtotal_cents)],
    ...(o.fee_cents > 0 ? [[o.shared ? "Your part of the fees" : "Fees", usd(o.fee_cents)] as const] : []),
    ...((o.tax_cents ?? 0) > 0 ? [["Sales tax", usd(o.tax_cents!)] as const] : []),
    [bilt ? "Paid with Bilt" : "Held on your card", usd(o.paid_cents)],
  ];
  const lead = bilt
    ? `Bilt confirmed your payment of ${usd(o.paid_cents)}.`
    : `We placed a hold of ${usd(o.paid_cents)} on your card. You're only charged if the order goes ahead; otherwise the hold is released.`;
  const next = o.shared
    ? `You're in the ${o.window} building cart. We'll email you when the building's order is placed.`
    : `Your ${o.brand ? `${o.brand} ` : ""}order is being placed now. We'll email you again when it's confirmed.`;
  const subject = bilt ? `Payment received: ${usd(o.paid_cents)} with Bilt` : `Card hold placed: ${usd(o.paid_cents)}`;
  const text = [
    `Hi ${first},`,
    "",
    lead,
    next,
    "",
    ...rows.map(([a, b]) => `${a}  ${b}`),
    "",
    ...totals.map(([a, b]) => `${a}: ${b}`),
    "",
    `${bilt ? "Bilt payment" : "Card hold"} reference: ${o.payment_ref}`,
  ].join("\n");
  const td = 'style="padding:6px 0;border-bottom:1px solid #eee"';
  const last = totals.length - 1;
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:520px;margin:auto;color:#111">
<div style="background:#FFD60A;padding:8px 16px;border-radius:14px 14px 0 0"><img src="cid:pod-logo" alt="Pod" width="80" height="80" style="display:block;border:0"></div>
<div style="padding:24px;background:#fff;border:1px solid #eee;border-top:0;border-radius:0 0 14px 14px">
<h1 style="font-size:22px;margin:0 0 8px">${bilt ? "Payment received" : "Card hold placed"}</h1>
<p style="margin:0 0 16px;color:#444">Hi ${esc(first)}, ${esc(bilt ? lead : lead[0]!.toLowerCase() + lead.slice(1))} ${esc(next)}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${rows.map(([a, b]) => `<tr><td ${td}>${esc(a)}</td><td ${td} align="right">${b}</td></tr>`).join("\n")}
${totals.map(([a, b], i) => `<tr><td style="padding:6px 0${i === last ? ";font-weight:700" : ""}">${a}</td><td align="right" style="padding:6px 0${i === last ? ";font-weight:700" : ""}">${b}</td></tr>`).join("\n")}
</table>
<p style="margin:20px 0 0;font-size:12px;color:#888">${bilt ? "Bilt payment" : "Card hold"} reference ${esc(o.payment_ref)}</p>
</div></div>`;
  return { to: o.to, subject, html, text };
}
