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
  DEMO_CLOCK: z.enum(["on", "off"]).default("on"),
});
export type Config = z.infer<typeof ConfigSchema>;
export const loadConfig = (env: Record<string, string | undefined> = process.env): Config =>
  ConfigSchema.parse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== "")));
