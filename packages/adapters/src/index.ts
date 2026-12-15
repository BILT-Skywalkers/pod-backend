import { demoData } from "../../core/src/index.ts";
import { loadConfig, type Config } from "./config.ts";
import { DynamoStore } from "./store/dynamo.ts";
import { MemoryStore } from "./store/memory.ts";
import type { Store } from "./store/types.ts";
import { MemoryFiles, type Files, type PodCloser } from "./aws/index.ts";
import { AwsCloser, S3Files, SqsQueue } from "./aws/live.ts";
import {
  MockBiltCheckout,
  type BiltCheckout,
  type BiltMember,
  type ConciergeClient,
  MockBiltMember,
  UnavailableConcierge,
} from "./bilt/index.ts";
import { LiveBiltMember } from "./bilt/live.ts";
import { LiveBiltPay, MockBiltPay, type BiltPay } from "./bilt/pay.ts";
import { MockLlm, type LlmClient } from "./llm/index.ts";
import { LiveLlm } from "./llm/live.ts";
import { MockProxyFetcher } from "./massive/index.ts";
import { MockString, type StringClient } from "./string/index.ts";
import { MockNotifier } from "./twilio/index.ts";
import { MockMailer, ResendMailer, SmtpMailer, type Mailer } from "./email/index.ts";
import { MockWhop, type WhopPayments } from "./whop/index.ts";
import { LiveWhop } from "./whop/live.ts";

export * from "./config.ts";
export * from "./store/types.ts";
export * from "./store/memory.ts";
export * from "./store/dynamo.ts";
export * from "./aws/index.ts";
export * from "./bilt/index.ts";
export * from "./bilt/live.ts";
export * from "./bilt/pay.ts";
export * from "./llm/index.ts";
export * from "./massive/index.ts";
export * from "./string/index.ts";
export * from "./twilio/index.ts";
export * from "./email/index.ts";
export * from "./whop/index.ts";
export * from "./whop/live.ts";

/** Real time plus this offset puts the demo at 5:00 PM on Dec 12, whatever the hour. */
export const demoClockOffset = (cfg: Config, now = Date.now()) =>
  cfg.DEMO_CLOCK === "on" ? Date.parse(demoData().now) - now : 0;

/** Explicit keys on Netlify, the function's own role on Lambda. */
export function awsOptions(cfg: Config) {
  const { POD_AWS_ACCESS_KEY_ID: accessKeyId, POD_AWS_SECRET_ACCESS_KEY: secretAccessKey } = cfg;
  return {
    region: cfg.POD_AWS_REGION,
    ...(accessKeyId && secretAccessKey && { credentials: { accessKeyId, secretAccessKey } }),
  };
}
export const dynamoFromConfig = (cfg: Config) =>
  new DynamoStore({ table: cfg.DDB_TABLE, endpoint: cfg.DDB_ENDPOINT, ...awsOptions(cfg) });
/** Null when there is no workflow to call: the server then runs the lifecycle in its own process. */
export const closerFromConfig = (cfg: Config): PodCloser | null =>
  cfg.DATA_MODE === "live" && cfg.POD_STATE_MACHINE_ARN && cfg.SCHEDULER_ROLE_ARN
    ? new AwsCloser(awsOptions(cfg), cfg.POD_STATE_MACHINE_ARN, cfg.SCHEDULER_ROLE_ARN)
    : null;
export async function createAdapters(cfg: Config = loadConfig()) {
  for (const m of ["MASSIVE", "TWILIO"] as const)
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
  if (cfg.BILT_MODE === "live" && (!cfg.SESSION_SECRET || !cfg.BUILDING_HASH_PEPPER))
    throw new Error("BILT_MODE=live needs SESSION_SECRET and BUILDING_HASH_PEPPER");
  if (cfg.BILT_MODE !== "live" && cfg.SAMPLE_RESIDENTS === "on" && !cfg.SESSION_SECRET)
    throw new Error("SAMPLE_RESIDENTS=on needs SESSION_SECRET");
  const bilt: BiltMember = cfg.BILT_MODE === "live" ? new LiveBiltMember(cfg.BILT_MCP_URL) : new MockBiltMember();
  const llm: LlmClient =
    cfg.LLM_MODE === "live"
      ? new LiveLlm({ apiKey: cfg.ANTHROPIC_API_KEY, planner: cfg.MODEL_PLANNER, fast: cfg.MODEL_FAST })
      : new MockLlm();
  const files: Files =
    cfg.DATA_MODE === "live" && cfg.S3_BUCKET ? new S3Files(awsOptions(cfg), cfg.S3_BUCKET) : new MemoryFiles();
  return {
    cfg,
    store,
    files,
    closer: closerFromConfig(cfg),
    whop,
    bilt,
    checkout: new MockBiltCheckout() as BiltCheckout,
    /** "Pay with Bilt", the member's own share only. */
    biltPay: (cfg.BILT_CHECKOUT_MODE === "live"
      ? new LiveBiltPay({
          apiUrl: cfg.BILT_CHECKOUT_BASE_URL,
          tokenUrl: cfg.BILT_CHECKOUT_TOKEN_URL,
          pageUrl: cfg.BILT_CHECKOUT_PAGE_URL,
          clientId: cfg.BILT_CHECKOUT_CLIENT_ID,
          clientSecret: cfg.BILT_CHECKOUT_CLIENT_SECRET,
          returnUrl: cfg.BILT_CHECKOUT_RETURN_URL,
        })
      : new MockBiltPay()) as BiltPay,
    concierge: new UnavailableConcierge() as ConciergeClient,
    llm,
    /** Null when there is no queue: the server then runs the prompt in its own process. */
    prompts:
      cfg.DATA_MODE === "live" && cfg.PROMPT_QUEUE_URL ? new SqsQueue(awsOptions(cfg), cfg.PROMPT_QUEUE_URL) : null,
    /** The scrape worker swaps in the live one; nothing else opens a browser. */
    string: new MockString() as StringClient,
    visits:
      cfg.DATA_MODE === "live" && cfg.STRING_MODE === "live" && cfg.SCRAPE_QUEUE_URL
        ? new SqsQueue(awsOptions(cfg), cfg.SCRAPE_QUEUE_URL)
        : null,
    proxy: new MockProxyFetcher(),
    notifier: new MockNotifier(),
    mailer: (cfg.EMAIL_MODE === "live" && cfg.EMAIL_PROVIDER === "smtp"
      ? new SmtpMailer({
          host: cfg.SMTP_HOST,
          port: cfg.SMTP_PORT,
          user: cfg.SMTP_USER,
          pass: cfg.SMTP_PASS,
          // Gmail only sends as the account itself, so the default Resend sender is replaced.
          from: cfg.EMAIL_FROM.includes("resend.dev") ? `Pod <${cfg.SMTP_USER}>` : cfg.EMAIL_FROM,
          toOverride: cfg.EMAIL_TO_OVERRIDE,
        })
      : cfg.EMAIL_MODE === "live"
        ? new ResendMailer({ apiKey: cfg.RESEND_API_KEY, from: cfg.EMAIL_FROM, toOverride: cfg.EMAIL_TO_OVERRIDE })
        : new MockMailer()) as Mailer,
  };
}
export type Adapters = Awaited<ReturnType<typeof createAdapters>>;
