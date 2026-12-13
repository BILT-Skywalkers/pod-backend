import { closerFromConfig, demoClockOffset, dynamoFromConfig, loadConfig } from "@pod/adapters";
import { DEMO_BUILDING, demoData, neighborCarts } from "@pod/core";
const cfg = loadConfig();
if (cfg.DATA_MODE !== "live") {
  console.log(
    "DATA_MODE=mock: the server seeds its in-memory store on start, so there is nothing to write. Set DATA_MODE=live to seed DynamoDB.",
  );
} else {
  const offset = demoClockOffset(cfg);
  const d = { ...demoData(), ...neighborCarts(DEMO_BUILDING, new Date(Date.now() + offset)) };
  const store = dynamoFromConfig(cfg);
  await store.seed(d, offset);
  // Real buildings start with no carts: neighbors open them, or sign-in adds samples with SAMPLE_NEIGHBORS=on.
  for (const b of await store.realBuildings()) {
    await store.resetBuilding(b.hash, { pods: [], shares: [] });
    console.log(`Cleared the carts, orders and savings in ${b.name}.`);
  }
  console.log(
    `Seeded ${cfg.DDB_TABLE}: ${d.catalog.length} products, ${d.pods.length} building carts, ${d.members.length} demo members.`,
  );
  console.log(`Pod runs on ${offset ? "the demo clock: 5:00 PM on Dec 12" : "real time"}.`);
  const closer = closerFromConfig(cfg);
  if (!closer) console.log("No workflow configured (POD_STATE_MACHINE_ARN), so these carts won't close by themselves.");
  else
    for (const p of d.pods) {
      const at = new Date(Date.parse(p.closes_at) - offset);
      await closer.schedule(p, at);
      console.log(`  ${p.building_name}: ${p.label} closes at ${at.toLocaleTimeString()} your time`);
    }
}
