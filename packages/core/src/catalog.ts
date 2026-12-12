import { ProductSchema, type Category, type Product } from "./types.ts";

/** Seed catalog. Prices are placeholders until a live source replaces them. Format: name|size|cents|keywords */
const RAW: Record<Category, string> = {
  produce: `Bananas|1 bunch|199|fruit
Gala Apples|3 lb|449|fruit apple
Honeycrisp Apples|2 lb|549|fruit apple
Navel Oranges|3 lb|499|fruit citrus
Lemons|4 ct|279|citrus
Limes|4 ct|249|citrus
Strawberries|16 oz|499|fruit berries
Blueberries|11 oz|549|fruit berries
Raspberries|6 oz|449|fruit berries
Red Grapes|2 lb|599|fruit
Avocados|4 ct|499|guacamole
Roma Tomatoes|1 lb|229|tomato
Cherry Tomatoes|10 oz|349|tomato salad
Cucumber|1 ct|129|salad
Baby Spinach|5 oz|349|greens salad
Romaine Hearts|3 ct|399|lettuce salad
Spring Mix|5 oz|379|greens lettuce salad
Broccoli Crowns|1 lb|279|vegetable
Baby Carrots|1 lb|199|vegetable snack
Celery|1 bunch|229|vegetable
Yellow Onions|2 lb|249|onion
Red Onion|1 ct|129|onion
Garlic|3 ct|179|
Russet Potatoes|5 lb|449|potato
Sweet Potatoes|2 lb|329|potato
Red Bell Pepper|1 ct|169|pepper vegetable
White Mushrooms|8 oz|279|vegetable
Fresh Ginger|4 oz|149|
Cilantro|1 bunch|129|herb
Fresh Basil|0.75 oz|279|herb`,
  dairy: `Oat Milk|64 oz|549|milk dairy-free plant
Whole Milk|1 gal|479|milk
2% Milk|1 gal|469|milk reduced fat
Skim Milk|64 oz|319|milk fat free
Almond Milk|64 oz|429|milk dairy-free plant
Lactose-Free Milk|52 oz|529|milk
Large Eggs|12 ct|499|egg
Organic Eggs|12 ct|699|egg
Egg Whites|16 oz|449|egg
Salted Butter|16 oz|549|
Unsalted Butter|16 oz|549|baking
Greek Yogurt|32 oz|599|plain
Strawberry Yogurt|5.3 oz|149|
Vanilla Skyr|5.3 oz|189|yogurt
Shredded Cheddar|8 oz|399|cheese
Sliced Provolone|8 oz|449|cheese sandwich
Fresh Mozzarella|8 oz|499|cheese
Parmesan Wedge|7 oz|799|cheese
Feta Crumbles|6 oz|449|cheese salad
Cream Cheese|8 oz|349|bagel
String Cheese|12 ct|599|snack cheese
Sour Cream|16 oz|299|
Heavy Cream|16 oz|449|baking
Half and Half|32 oz|429|coffee creamer
Cottage Cheese|16 oz|379|`,
  bakery: `Sourdough Loaf|24 oz|599|bread
Whole Wheat Bread|20 oz|429|bread sandwich
White Sandwich Bread|20 oz|349|bread
Multigrain Bread|24 oz|499|bread
Plain Bagels|6 ct|449|bagel breakfast
Everything Bagels|6 ct|449|bagel breakfast
English Muffins|6 ct|399|breakfast
Flour Tortillas|10 ct|379|taco wrap
Corn Tortillas|30 ct|329|taco
Hamburger Buns|8 ct|399|bun
Hot Dog Buns|8 ct|399|bun
Croissants|4 ct|549|breakfast pastry
Blueberry Muffins|4 ct|599|breakfast
Pita Bread|6 ct|349|bread
Naan|2 ct|399|bread`,
  household: `Paper Towels|6 rolls|1199|
Toilet Paper|12 rolls|1299|bathroom tissue
Facial Tissues|3 boxes|599|tissue
Dish Soap|19 oz|399|cleaning
Dishwasher Pods|30 ct|1199|detergent cleaning
Laundry Detergent|92 oz|1399|cleaning
Dryer Sheets|80 ct|599|laundry
All-Purpose Cleaner|32 oz|449|cleaning spray
Disinfecting Wipes|75 ct|599|cleaning
Trash Bags|45 ct|999|garbage 13 gal
Sponges|6 ct|499|cleaning
Aluminum Foil|75 sq ft|549|kitchen
Plastic Wrap|200 sq ft|399|kitchen
Sandwich Bags|100 ct|399|ziploc
Hand Soap|12 oz|349|bathroom
AA Batteries|8 ct|899|
Glass Cleaner|23 oz|399|cleaning spray`,
  pantry: `Coffee Beans|12 oz|999|coffee whole bean
Ground Coffee|12 oz|899|coffee
Green Tea|40 ct|499|tea
Spaghetti|16 oz|199|pasta
Penne|16 oz|199|pasta
Marinara Sauce|24 oz|449|pasta tomato
Basil Pesto|6.7 oz|499|pasta
Jasmine Rice|5 lb|899|rice
Brown Rice|2 lb|399|rice
Quinoa|16 oz|599|grain
Black Beans|15 oz|149|beans can
Chickpeas|15 oz|149|beans garbanzo can
Crushed Tomatoes|28 oz|249|can
Tuna in Water|4 ct|599|can fish
Chicken Broth|32 oz|299|soup stock
Peanut Butter|16 oz|399|spread
Almond Butter|12 oz|899|spread
Strawberry Jam|18 oz|429|spread jelly
Honey|12 oz|599|
Rolled Oats|42 oz|549|oatmeal breakfast
Granola|12 oz|549|breakfast cereal
Toasted Oat Cereal|18 oz|549|breakfast
Pancake Mix|32 oz|449|breakfast
Maple Syrup|12 oz|899|breakfast
All-Purpose Flour|5 lb|449|baking
Granulated Sugar|4 lb|399|baking
Olive Oil|16.9 oz|1099|cooking
Sea Salt|26 oz|299|spice
Black Pepper|3 oz|499|spice
Ketchup|20 oz|379|condiment
Dijon Mustard|12 oz|379|condiment
Mayonnaise|30 oz|599|condiment
Soy Sauce|15 oz|349|condiment
Hot Sauce|12 oz|399|condiment`,
  drinks: `Sparkling Water|12 pack|599|seltzer lime
Spring Water|24 pack|549|
Orange Juice|52 oz|499|breakfast
Apple Juice|64 oz|399|
Cranberry Juice|64 oz|449|
Cola|12 pack|849|soda
Diet Cola|12 pack|849|soda
Ginger Ale|12 pack|849|soda
Lemonade|52 oz|349|
Cold Brew|48 oz|599|coffee
Coconut Water|33.8 oz|449|
Kombucha|16 oz|379|ginger
Sports Drink|8 pack|799|electrolyte`,
  snacks: `Tortilla Chips|13 oz|449|
Potato Chips|8 oz|429|
Pretzels|16 oz|379|
Popcorn|5 oz|399|
Salsa|16 oz|429|dip
Taco Shells|12 ct|329|tacos
Taco Seasoning|1 oz|129|tacos spice
Hummus|10 oz|449|dip
Guacamole|8 oz|549|dip
Trail Mix|10 oz|699|nuts
Roasted Almonds|16 oz|899|nuts
Granola Bars|6 ct|449|
Dark Chocolate Bar|3 oz|349|candy
Chocolate Chip Cookies|13 oz|449|
Graham Crackers|14 oz|449|
Cheese Crackers|12 oz|449|
Rice Cakes|4.5 oz|349|`,
  frozen: `Ground Beef|1 lb|699|meat tacos burgers
Vanilla Ice Cream|48 oz|599|dessert
Chocolate Ice Cream|16 oz|549|dessert
Cheese Pizza|1 ct|699|
Pepperoni Pizza|1 ct|749|
Frozen Broccoli|12 oz|249|vegetable
Frozen Peas|12 oz|229|vegetable
Frozen Mixed Berries|16 oz|599|fruit smoothie
Frozen Waffles|10 ct|399|breakfast
Veggie Burgers|4 ct|599|
Chicken Nuggets|29 oz|999|
Shrimp Dumplings|10 oz|699|
French Fries|28 oz|449|
Ice|7 lb|349|`,
};
const ICONS: Record<string, string> = {
  "oat-milk": "milk",
  bananas: "banana",
  "large-eggs": "eggs",
  "coffee-beans": "coffee",
};
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/%/g, "-pct")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const SEED_CATALOG: Product[] = Object.entries(RAW).flatMap(([category, rows]) =>
  rows.split("\n").map((row) => {
    const [name = "", size = "", price = "", kw = ""] = row.split("|");
    const id = slug(name);
    return ProductSchema.parse({
      product_id: id,
      name,
      size,
      price_cents: Number(price),
      category,
      keywords: kw.split(" ").filter(Boolean),
      icon: ICONS[id] ?? category,
    });
  }),
);

const norm = (w: string) => w.replace(/(ies)$/, "y").replace(/([^s])s$/, "$1");
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(norm);
/** Every query word must prefix-match the name, keywords or category; name matches rank first. */
export function searchCatalog(products: readonly Product[], q: string, limit = 24): Product[] {
  const qs = words(q);
  if (!qs.length) return products.slice(0, limit);
  return products
    .map((p) => {
      const name = words(p.name);
      const rest = [...p.keywords.flatMap(words), ...words(p.category)];
      let score = 0;
      for (const w of qs) {
        if (name.includes(w)) score += 4;
        else if (name.some((n) => n.startsWith(w))) score += 3;
        else if (rest.some((n) => n.startsWith(w))) score += 1;
        else return { p, score: 0 };
      }
      return { p, score: score - name.length * 0.01 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.p);
}
