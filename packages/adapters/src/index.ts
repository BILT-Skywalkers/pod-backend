import { demoData } from "../../core/src/index.ts";
import { loadConfig, type Config } from "./config.ts";
import { DynamoStore } from "./store/dynamo.ts";
import { MemoryStore } from "./store/memory.ts";
import type { Store } from "./store/types.ts";
import { MockBiltCheckout, MockBiltMember, UnavailableConcierge } from "./bilt/index.ts";
import { MockLlm } from "./llm/index.ts";
import { MockProxyFetcher } from "./massive/index.ts";
import { MockString } from "./string/index.ts";
import { MockNotifier } from "./twilio/index.ts";
import { MockWhop, type WhopPayments } from "./whop/index.ts";
import { LiveWhop } from "./whop/live.ts";

export * from "./config.ts";
export * from "./store/types.ts";
export * from "./store/memory.ts";
export * from "./store/dynamo.ts";
export * from "./bilt/index.ts";
export * from "./llm/index.ts";
export * from "./massive/index.ts";
export * from "./string/index.ts";
export * from "./twilio/index.ts";
export * from "./whop/index.ts";
export * from "./whop/live.ts";

/** Real time plus this offset puts the demo at 5:00 PM on Dec 12, whatever the hour. */
export const demoClockOffset = (cfg: Config, now = Date.now()) =>
  cfg.DEMO_CLOCK === "on" ? Date.parse(demoData().now) - now : 0;

export function dynamoFromConfig(cfg: Config) {
  const { POD_AWS_ACCESS_KEY_ID: accessKeyId, POD_AWS_SECRET_ACCESS_KEY: secretAccessKey } = cfg;
  return new DynamoStore({
    table: cfg.DDB_TABLE,
    region: cfg.POD_AWS_REGION,
    endpoint: cfg.DDB_ENDPOINT,
    ...(accessKeyId && secretAccessKey && { credentials: { accessKeyId, secretAccessKey } }),
  });
}
export async function createAdapters(cfg: Config = loadConfig()) {
  for (const m of ["BILT", "STRING", "LLM", "MASSIVE", "TWILIO"] as const)
    if (cfg[`${m}_MODE`] === "live") throw new Error(`${m}_MODE=live isn't built yet; use mock`);
  let store: Store;
  if (cfg.DATA_MODE === "live") store = dynamoFromConfig(cfg);
  else {
    store = new MemoryStore();
    await store.seed(demoData(), demoClockOffset(cfg));
  }
  const whop: WhopPayments =
    cfg.WHOP_MODE === "live"
      ? new LiveWhop({
          apiKey: cfg.WHOP_API_KEY,
          accountId: cfg.WHOP_COMPANY_ID,
          env: cfg.WHOP_ENV,
          versionDate: cfg.WHOP_API_VERSION_DATE,
        })
      : new MockWhop();
  return {
    cfg,
    store,
    whop,
    bilt: new MockBiltMember(),
    checkout: new MockBiltCheckout(),
    concierge: new UnavailableConcierge(),
    llm: new MockLlm(),
    string: new MockString(),
    proxy: new MockProxyFetcher(),
    notifier: new MockNotifier(),
  };
}
export type Adapters = Awaited<ReturnType<typeof createAdapters>>;
