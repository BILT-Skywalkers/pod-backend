import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { include: ["packages/**/*.test.ts", "netlify/**/*.test.ts", "workers/**/*.test.ts"] },
});
