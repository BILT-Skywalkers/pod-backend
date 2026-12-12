/**
 * Downloads ingredient photos from TheMealDB into the web app: npm run photos
 * Needs cwebp (brew install webp). Products with no honest match keep their drawn icon.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { SEED_CATALOG } from "../packages/core/src/index.ts";

const OUT = "apps/web/public/products";
// product_id=TheMealDB ingredient
const PHOTOS = `bananas=Banana|gala-apples=Apples|honeycrisp-apples=Braeburn Apples|navel-oranges=Orange|lemons=Lemons|limes=Lime
strawberries=Strawberries|blueberries=Blueberries|raspberries=Raspberries|avocados=Avocado|roma-tomatoes=Plum Tomatoes
cherry-tomatoes=Cherry Tomatoes|cucumber=Cucumber|baby-spinach=Spinach|romaine-hearts=Little Gem Lettuce|spring-mix=Baby Lettuce Leaves
broccoli-crowns=Broccoli|baby-carrots=Carrots|celery=Celery|yellow-onions=Yellow Onion|red-onion=Red Onions|garlic=Garlic
russet-potatoes=Russet Potato|red-bell-pepper=Red Pepper|white-mushrooms=Mushrooms|fresh-ginger=Ginger
cilantro=Cilantro|fresh-basil=Fresh Basil|oat-milk=Milk|whole-milk=Whole Milk|2-pct-milk=Semi-skimmed Milk|skim-milk=Milk
lactose-free-milk=Milk|almond-milk=Almond Milk|large-eggs=Eggs|organic-eggs=Free-range Eggs, Beaten|egg-whites=Egg White
salted-butter=Salted Butter|unsalted-butter=Unsalted Butter|greek-yogurt=Greek Yogurt|vanilla-skyr=Natural Yoghurt
shredded-cheddar=Shredded Mexican Cheese|sliced-provolone=Cheese Slices|fresh-mozzarella=Mozzarella|parmesan-wedge=Parmesan
feta-crumbles=Feta|cream-cheese=Cream Cheese|sour-cream=Sour Cream|heavy-cream=Heavy Cream|half-and-half=Single Cream
sourdough-loaf=Crusty Bread|whole-wheat-bread=Wholegrain Bread|white-sandwich-bread=White bread
multigrain-bread=Rye Bread|english-muffins=English Muffins|flour-tortillas=Flour Tortilla|corn-tortillas=Corn Tortillas
hamburger-buns=Buns|pita-bread=Pita Bread|naan=Naan Bread|coffee-beans=Coffee|spaghetti=Spaghetti
penne=Penne Rigate|marinara-sauce=Tomato Sauce|jasmine-rice=Jasmine Rice|brown-rice=Brown Rice|quinoa=Quinoa|black-beans=Black Beans
chickpeas=Chickpeas|crushed-tomatoes=Canned Tomatoes|chicken-broth=Chicken Stock|peanut-butter=Peanut Butter
strawberry-jam=Jam|honey=Honey|rolled-oats=Rolled Oats|maple-syrup=Maple Syrup|all-purpose-flour=Plain Flour
granulated-sugar=Granulated Sugar|olive-oil=Olive Oil|sea-salt=Sea Salt|black-pepper=Black Pepper|ketchup=Tomato Ketchup
dijon-mustard=Dijon Mustard|mayonnaise=Mayonnaise|soy-sauce=Soy Sauce|hot-sauce=Hotsauce|sparkling-water=Soda Water|spring-water=Water
orange-juice=Orange Juice|pretzels=Pretzels|salsa=Salsa|taco-shells=Hard Taco Shells|taco-seasoning=Fajita Seasoning|hummus=Hummus
roasted-almonds=Almonds|dark-chocolate-bar=Dark Chocolate|ground-beef=Ground Beef|vanilla-ice-cream=Ice Cream|frozen-broccoli=Broccoli
frozen-peas=Frozen Peas|frozen-mixed-berries=Frozen Mixed Berries|french-fries=Fries`;

mkdirSync(OUT, { recursive: true });
const known = new Set(SEED_CATALOG.map((p) => p.product_id));
const got: string[] = [];
for (const [id, name] of PHOTOS.split(/[|\n]/).map((x) => x.split("=") as [string, string])) {
  if (!known.has(id)) throw new Error(`no product ${id}`);
  const r = await fetch(`https://www.themealdb.com/images/ingredients/${encodeURIComponent(name)}.png`);
  if (!r.ok || !r.headers.get("content-type")?.startsWith("image/png")) {
    console.log(`no photo for ${id} (${name}): ${r.status}`);
    continue;
  }
  execFileSync("cwebp", ["-quiet", "-q", "80", "-resize", "240", "0", "-o", `${OUT}/${id}.webp`, "--", "-"], {
    input: Buffer.from(await r.arrayBuffer()),
  });
  got.push(id);
  await new Promise((done) => setTimeout(done, 150));
}
writeFileSync(
  "apps/web/src/photos.ts",
  `// Written by scripts/photos.ts. Photos: TheMealDB.\nexport const PHOTOS = new Set(${JSON.stringify(got)});\n`,
);
console.log(`${got.length} of ${known.size} products have a photo`);
