/**
 * Closes a building cart now instead of at its deadline. Usage: npm run close -- pod_42 [--order-fails]
 * In a real building, pass the order number shown under Help on the order's page.
 */
import { closerFromConfig, dynamoFromConfig, loadConfig } from "@pod/adapters";
import { DEMO_BUILDING } from "@pod/core";
const [cart = "pod_42", flag] = process.argv.slice(2);
const pod_id = cart.split(/[?#]/)[0]!.split("/").at(-1)!;
const cfg = loadConfig({ ...process.env, DATA_MODE: "live" });
const closer = closerFromConfig(cfg);
if (!closer) throw new Error("Set POD_STATE_MACHINE_ARN and SCHEDULER_ROLE_ARN in .env first");
const store = dynamoFromConfig(cfg);
const building_hash = (await store.listShares(pod_id))[0]?.building_hash ?? DEMO_BUILDING.hash;
const look = () => store.getPod(building_hash, pod_id);
let pod = await look();
if (pod?.status !== "OPEN")
  throw new Error(pod ? `${pod_id} is already ${pod.status}. Reseed first.` : `No cart ${pod_id}`);
await closer.closeNow({
  building_hash,
  pod_id,
  force: true,
  ...(flag === "--order-fails" && { drill: "order_fails" as const }),
});
let last = "";
for (let i = 0; i < 120 && last !== "CONFIRMED" && last !== "CANCELED"; i++) {
  await new Promise((r) => setTimeout(r, 500));
  pod = await look();
  if (pod && pod.status !== last) console.log((last = pod.status), `$${(pod.total_cents / 100).toFixed(2)}`);
}
// A canceled cart still has money to give back, so wait for that too.
const unsettled = async () =>
  last === "CANCELED" && (await store.listShares(pod_id)).some((s) => s.state === "HELD" || s.state === "CHARGED");
for (let i = 0; i < 60 && (await unsettled()); i++) await new Promise((r) => setTimeout(r, 500));
for (const s of await store.listShares(pod_id)) console.log(" ", s.user_id, s.state);
