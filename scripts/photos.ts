/**
 * Downloads the product photos listed in photos.json into the web app: npm run photos
 * Most come from the Amazon Reviews 2023 research dataset, two from TheMealDB. Needs cwebp (brew install webp).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { SEED_CATALOG } from "../packages/core/src/index.ts";
import photos from "./photos.json" with { type: "json" };

const OUT = "apps/web/public/products";
mkdirSync(OUT, { recursive: true });
const list: Record<string, { title: string; url: string }> = photos;
let failed = 0;
for (const { product_id } of SEED_CATALOG) {
  const url = list[product_id]?.url;
  const r = url ? await fetch(url) : null;
  if (!r?.ok) {
    failed++;
    console.log(`no photo for ${product_id}: ${r?.status ?? "not listed"}`);
    continue;
  }
  execFileSync("cwebp", ["-quiet", "-q", "82", "-resize", "0", "260", "-o", `${OUT}/${product_id}.webp`, "--", "-"], {
    input: Buffer.from(await r.arrayBuffer()),
  });
}
console.log(`${SEED_CATALOG.length - failed} of ${SEED_CATALOG.length} products have a photo`);
process.exit(failed ? 1 : 0);
