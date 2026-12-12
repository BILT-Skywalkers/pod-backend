import { demoClockOffset, dynamoFromConfig, loadConfig } from "@pod/adapters";
import { demoData } from "@pod/core";
const cfg = loadConfig();
if (cfg.DATA_MODE !== "live") {
  console.log(
    "DATA_MODE=mock: the server seeds its in-memory store on start, so there is nothing to write. Set DATA_MODE=live to seed DynamoDB.",
  );
} else {
  const d = demoData();
  await dynamoFromConfig(cfg).seed(d, demoClockOffset(cfg));
  console.log(
    `Seeded ${cfg.DDB_TABLE}: ${d.catalog.length} products, ${d.pods.length} building carts, ${d.members.length} demo members.`,
  );
}
