import { expect, it } from "vitest";
import { createApp } from "./app.ts";
it("reports health without leaking configuration values", async () => {
  const r = await createApp().request("/api/health");
  const body = (await r.json()) as { ok: boolean; products: number; modes: Record<string, string> };
  expect(r.status).toBe(200);
  expect(body.products).toBeGreaterThanOrEqual(150);
  expect(new Set(Object.values(body.modes))).toEqual(new Set(["mock"]));
});
