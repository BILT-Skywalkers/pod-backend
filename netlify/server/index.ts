import type { Config } from "@netlify/server";
import { createApp } from "./app.ts";

const app = createApp();
export default { fetch: (req: Request) => app.fetch(req) };
export const config: Config = {
  path: ["/api/*", "/ws"],
  // Netlify's bundler leaves out the AWS SDK because Lambda provides it. Netlify Server doesn't, so ship it here.
  // Keep this a plain list: it is read without running the file.
  includedFiles: [
    "../../node_modules/@aws-sdk/**",
    "../../node_modules/@smithy/**",
    "../../node_modules/@aws/**",
    "../../node_modules/bowser/**",
    "../../node_modules/mnemonist/**",
    "../../node_modules/obliterator/**",
    "../../node_modules/tslib/**",
  ],
};
