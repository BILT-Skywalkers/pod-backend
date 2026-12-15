import { z } from "zod";
const mode = z.enum(["mock", "live"]).default("mock");
const opt = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());
export const ConfigSchema = z.object({
  DATA_MODE: mode,
  BILT_MODE: mode,
  WHOP_MODE: mode,
  STRING_MODE: mode,
  LLM_MODE: mode,
  MASSIVE_MODE: mode,
  TWILIO_MODE: mode,
  DDB_TABLE: z.string().default("pod-app"),
  DDB_ENDPOINT: opt,
  POD_AWS_REGION: z.string().default("us-east-1"),
  POD_AWS_ACCESS_KEY_ID: opt,
  POD_AWS_SECRET_ACCESS_KEY: opt,
  WHOP_ENV: z.string().default("sandbox"),
  WHOP_API_KEY: opt,
  WHOP_COMPANY_ID: opt,
  WHOP_WEBHOOK_SECRET: opt,
  WHOP_API_VERSION_DATE: opt,
  POD_STATE_MACHINE_ARN: opt,
  SCHEDULER_ROLE_ARN: opt,
  S3_BUCKET: opt,
  PROMPT_QUEUE_URL: opt,
  SCRAPE_QUEUE_URL: opt,
  STRING_API_KEY: opt,
  ANTHROPIC_API_KEY: opt,
  MODEL_PLANNER: z.string().default("claude-sonnet-5-5"),
  MODEL_FAST: z.string().default("claude-haiku-5-5"),
  BILT_MCP_URL: z.string().default("https://mcp.bilt.com/mcp"),
  BILT_OAUTH_AUTHORIZE_URL: z.string().default("https://www.bilt.com/realms/BILT/protocol/openid-connect/auth"),
  BILT_OAUTH_TOKEN_URL: z.string().default("https://www.bilt.com/realms/BILT/protocol/openid-connect/token"),
  BILT_CLIENT_ID: z.string().default("hackathon-connector"),
  /** Bilt's hackathon client only accepts this exact address, so local dev serves the app on port 45454. */
  BILT_REDIRECT_URI: z.string().default("http://localhost:45454/callback"),
  /** Separate from BILT_MODE so sign-in and checkout can be switched on one at a time. */
  /** "on" puts sample neighbors' carts in a real Bilt building that has none, so there is something to join. */
  SAMPLE_NEIGHBORS: z.enum(["on", "off"]).default("off"),
  /** "on" (local testing, with BILT_MODE=mock): sign in as one of two sample residents of the same building. */
  SAMPLE_RESIDENTS: z.enum(["on", "off"]).default("off"),
  BILT_CHECKOUT_MODE: mode,
  /** Delivery ZIP for sales tax when the Bilt lease has no address (the real one had none). */
  POD_DEFAULT_ZIP: z.string().default("11201"),
  BILT_CHECKOUT_BASE_URL: z.string().default("https://staging.partnerapi.biltrewards.com/partner/checkout/v1"),
  BILT_CHECKOUT_TOKEN_URL: z
    .string()
    .default("https://staging.biltrewards.com/realms/enterprise-partner/protocol/openid-connect/token"),
  BILT_CHECKOUT_PAGE_URL: z.string().default("https://staging.biltrewards.com/checkout"),
  BILT_CHECKOUT_CLIENT_ID: opt,
  BILT_CHECKOUT_CLIENT_SECRET: opt,
  /** Where Bilt's page sends the payer back to. `{pod_id}` is filled in. */
  BILT_CHECKOUT_RETURN_URL: z.string().default("http://localhost:45454/orders/{pod_id}"),
  EMAIL_MODE: mode,
  RESEND_API_KEY: opt,
  /** Resend's test sender works without a domain, but only delivers to your own Resend account's address. */
  EMAIL_FROM: z.string().default("Pod <onboarding@resend.dev>"),
  /** How live email is sent: Resend (needs a verified domain for other recipients) or any SMTP account. */
  EMAIL_PROVIDER: z.enum(["resend", "smtp"]).default("resend"),
  /** SMTP (Gmail: smtp.gmail.com, port 465, your Gmail address, and a 16-character App Password). */
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: opt,
  SMTP_PASS: opt,
  /** Testing: send every order email here (and to the sample resident, who has no address of their own). */
  EMAIL_TO_OVERRIDE: opt,
  /**
   * Stand-in until Bilt shares members' emails: "BiltUserId=email" pairs separated by ";" (the Bilt name works
   * too). Used only when Bilt sent no email. Testing and demos only.
   */
  BILT_MOCK_EMAILS: opt,
  /** What Pod asks Bilt for at sign-in. Bilt refuses "openid email" for our client, and then nobody can sign in. */
  BILT_OAUTH_SCOPE: z.string().default("openid"),
  SESSION_SECRET: opt,
  BUILDING_HASH_PEPPER: opt,
  DEMO_CLOCK: z.enum(["on", "off"]).default("on"),
  /** How long a cart a neighbor starts stays open for others. Then it's ordered, or released if it's under the minimum. */
  /** For a demo: close a "Start a new cart" cart this soon after it reaches the minimum. 0 waits out the whole window. */
  CART_CLOSE_AFTER_MINIMUM_SECONDS: z.coerce.number().int().min(0).max(3600).default(0),
  CART_WINDOW_MINUTES: z.coerce.number().int().min(2).max(240).default(120),
});
export type Config = z.infer<typeof ConfigSchema>;
export const loadConfig = (env: Record<string, string | undefined> = process.env): Config =>
  ConfigSchema.parse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== "")));
