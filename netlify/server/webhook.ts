import type { Adapters } from "../../packages/adapters/src/index.ts";
import { WebhookVerificationError, unwrapWebhook } from "@whop/sdk/helpers";
import { z } from "zod";
import { createService } from "./service.ts";

const Event = z.object({ id: z.string().optional(), type: z.string(), data: z.unknown() });
const OurPayment = z.object({ id: z.string(), metadata: z.object({ pod_id: z.string(), share_id: z.string() }) });

/** Verifies on the raw body, handles each event once, then settles the share it names. */
export async function handleWhopWebhook(req: Request, a: Adapters): Promise<Response> {
  const key = a.cfg.WHOP_WEBHOOK_SECRET;
  if (!key) return new Response("webhook not configured", { status: 503 });
  let event: z.infer<typeof Event>;
  try {
    event = Event.parse(unwrapWebhook(await req.text(), { headers: Object.fromEntries(req.headers), key }));
  } catch (e) {
    if (e instanceof WebhookVerificationError) return new Response("bad signature", { status: 401 });
    return new Response("bad request", { status: 400 });
  }
  const payment = OurPayment.safeParse(event.data);
  if (!event.type.startsWith("payment.") || !payment.success) return new Response("ignored");

  const id = req.headers.get("webhook-id") ?? event.id;
  if (!id) return new Response("missing event id", { status: 400 });
  if (!(await a.store.claimEvent(id))) return new Response("already handled");
  try {
    const { id: payment_id, metadata } = payment.data;
    const result = await createService(a).paymentChanged({
      payment_id,
      pod_id: metadata.pod_id,
      share_id: metadata.share_id,
    });
    console.log("whop webhook", event.type, payment_id, result);
    return new Response(result);
  } catch (e) {
    await a.store.unclaimEvent(id);
    console.error("whop webhook failed", event.type, e);
    return new Response("try again", { status: 500 });
  }
}
