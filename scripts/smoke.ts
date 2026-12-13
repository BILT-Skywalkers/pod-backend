/** Health check of a running site, as a new visitor with their own account: npm run smoke -- https://pod-building-carts.netlify.app */
import { z } from "zod";

const base = (process.argv[2] ?? "https://pod-building-carts.netlify.app").replace(/\/$/, "");
const PRIVATE = /"(zip|card_token|building_hash|phone|payment_id|client_secret|run_id)"/;
let failed = 0;
let cookie = "";
async function check(name: string, run: () => Promise<unknown>) {
  const t = Date.now();
  try {
    const note = await run();
    console.log(`ok    ${name}${note ? `: ${note}` : ""} (${Date.now() - t} ms)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
  }
}
async function get(path: string) {
  const r = await fetch(base + path, { headers: { cookie }, signal: AbortSignal.timeout(30_000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 120)}`);
  if (path.startsWith("/api") && text.startsWith("<")) throw new Error("got a web page, not the API");
  if (PRIVATE.test(text)) throw new Error(`leaks ${PRIVATE.exec(text)![1]}`);
  return text;
}
const json = async <T extends z.ZodType>(path: string, shape: T): Promise<z.infer<T>> =>
  shape.parse(JSON.parse(await get(`/api${path}`)));

await check("page loads", async () => {
  if (!(await get("/")).includes('id="root"')) throw new Error("not our page");
});
await check("screens open by link", async () => {
  for (const path of ["/cart/whole", "/shops/marlow-bakery", "/brands/nomad"])
    if (!(await get(path)).includes('id="root"')) throw new Error(`no page at ${path}`);
});
await check("product photos", async () => {
  const r = await fetch(`${base}/products/oat-milk.webp`);
  if (!r.headers.get("content-type")?.includes("image")) throw new Error("not an image");
});
await check("server is up", async () => {
  await get("/api/health");
});
await check("sign in", async () => {
  const r = await fetch(`${base}/api/auth/bilt/start`, { redirect: "manual" });
  cookie = r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  if (!cookie.startsWith("pod_guest=")) throw new Error(`no new account (${r.status})`);
});
await check("shop", async () => {
  const h = await json(
    "/home",
    z.object({ building: z.string(), open_carts: z.number(), buy_again: z.array(z.unknown()) }),
  );
  return `${h.building}, ${h.open_carts} open carts`;
});
await check("cart starts empty", async () => {
  const { count } = await json("/cart", z.object({ count: z.number() }));
  if (count) throw new Error(`${count} items nobody added`);
  const r = await fetch(`${base}/api/cart/items`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ product_id: "coffee-beans", qty: 2 }),
  });
  if (!r.ok) throw new Error(`adding an item: ${r.status}`);
});
await check(
  "savings",
  async () => `${(await json("/savings", z.object({ saved_cents: z.number() }))).saved_cents} cents`,
);
await check("brands", async () => {
  const { brands } = await json("/brands", z.object({ brands: z.array(z.object({ name: z.string() })).min(1) }));
  return brands.map((b) => b.name).join(", ");
});
await check("card payments", async () => {
  const p = await json("/payments/config", z.object({ mode: z.string(), environment: z.string().optional() }));
  if (p.environment === "production") throw new Error("Whop is on live money");
  return `${p.mode}, ${p.environment ?? "no"} account`;
});
let pod: string | undefined;
await check("matching carts", async () => {
  const Option = z.object({ pod_id: z.string(), label: z.string() });
  const m = await json("/cart/matches", z.object({ best_match: Option.nullable(), open_carts: z.array(Option) }));
  pod = (m.best_match ?? m.open_carts[0])?.pod_id;
  return m.best_match?.label ?? "no best match";
});
await check("live totals", async () => {
  if (!pod) return "skipped, no open cart";
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws`, { headers: { cookie } } as never);
  try {
    return await new Promise<string>((done, fail) => {
      setTimeout(() => fail(new Error("no message in 15 s")), 15_000).unref();
      ws.onerror = () => fail(new Error("couldn't connect"));
      ws.onopen = () => ws.send(JSON.stringify({ pods: [pod] }));
      ws.onmessage = (e) => done(String(e.data).slice(0, 110));
    });
  } finally {
    ws.close();
  }
});
console.log(failed ? `${failed} failed` : "All good");
process.exit(failed ? 1 : 0);
