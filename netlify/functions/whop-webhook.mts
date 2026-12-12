import { createAdapters } from "../../packages/adapters/src/index.ts";
import { handleWhopWebhook } from "../server/webhook.ts";

const adapters = createAdapters();
export default async (req: Request) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  return handleWhopWebhook(req, await adapters);
};
export const config = { path: "/webhooks/whop" };
