/* Sample building deals: what pooling a brand order could look like. The screen labels them as samples. */
import type { ArtKey } from "../components/Art.tsx";

/* ---------- Brand deals ---------- */
export type BrandCategory = "Fashion" | "Beauty" | "Going out" | "Tech";

export type BrandDeal = {
  id: string;
  name: string;
  category: BrandCategory;
  offer: string;
  /** The brand's own site. */
  url: string;
  /** Optional photo, e.g. '/brands/sephora.jpg' in /public. Falls back to art. */
  image?: string;
  imagePosition?: string;
  /** The image is a full banner, so no heart is drawn over it. */
  banner?: boolean;
  art: ArtKey;
  tint: string;
} & (
  | { kind: "spend"; building: number; goal: number }
  | { kind: "seats"; booked: number; seats: number; cta: string; progressLabel: string }
);

export const BRAND_CATEGORIES: ("All" | BrandCategory)[] = ["All", "Fashion", "Beauty", "Going out", "Tech"];

export const BRAND_DEALS: BrandDeal[] = [
  {
    id: "sephora",
    url: "https://www.sephora.com",
    image: "/brands/sephora.webp",
    banner: true,
    name: "Sephora",
    category: "Beauty",
    offer: "Free shipping at $50",
    kind: "spend",
    building: 41,
    goal: 50,
    art: "lipstick",
    tint: "#FBE3E6",
  },
  {
    id: "american-eagle",
    url: "https://www.ae.com/us/en",
    image: "/brands/american-eagle.webp",
    name: "American Eagle",
    category: "Fashion",
    offer: "20% off orders of $75+",
    kind: "spend",
    building: 58,
    goal: 75,
    art: "tee",
    tint: "#E3EBF8",
  },
  {
    id: "adidas",
    url: "https://www.adidas.com/us",
    image: "/brands/adidas.webp",
    name: "adidas",
    category: "Fashion",
    offer: "30% off full price at $100",
    kind: "spend",
    building: 64,
    goal: 100,
    art: "sneaker",
    tint: "#E8ECEF",
  },
  {
    id: "uniqlo",
    url: "https://www.uniqlo.com/us/en/",
    image: "/brands/uniqlo.webp",
    banner: true,
    name: "Uniqlo",
    category: "Fashion",
    offer: "10% off and free shipping at $150",
    kind: "spend",
    building: 112,
    goal: 150,
    art: "knit",
    tint: "#F8E6E3",
  },
  {
    id: "hollister",
    url: "https://www.hollisterco.com/shop/us",
    image: "/brands/hollister.webp",
    name: "Hollister",
    category: "Fashion",
    offer: "Extra 10% off at $60",
    kind: "spend",
    building: 22,
    goal: 60,
    art: "wave",
    tint: "#FCEBD7",
  },
  {
    id: "amc",
    url: "https://www.amctheatres.com",
    image: "/brands/amc.webp",
    name: "AMC Theatres",
    category: "Going out",
    offer: "Up to 50% off for groups of 4",
    kind: "seats",
    booked: 2,
    seats: 4,
    cta: "Book 1 seat",
    progressLabel: "Movie night: 2 of 4 seats",
    art: "ticket",
    tint: "#ECE6F8",
  },
];

/* ---------- Partner shops ---------- */
/*
 * Sample local partners for the Shops tab. Bilt Checkout takes one store today, so these can't be ordered yet:
 * the screens say so, and picks stay on this device. Prices are integer cents; resident prices round half up.
 */
export type ShopItem = { id: string; name: string; price_cents: number; art: ArtKey; tint: string };
export type PartnerShop = {
  id: string;
  category: string;
  name: string;
  off_pct: number;
  art: ArtKey;
  tint: string;
  distance: string;
  drop: string;
  items: ShopItem[];
};

export const residentCents = (shop: PartnerShop, item: ShopItem) =>
  Math.round((item.price_cents * (100 - shop.off_pct)) / 100);

const BREAD = { art: "bread", tint: "#F7EDDD" } as const;
const COFFEE = { art: "coffee", tint: "#F1E7DC" } as const;
const MILK = { art: "milk", tint: "#E8EEFF" } as const;
const EGGS = { art: "eggs", tint: "#F6EFE6" } as const;
const APPLE = { art: "apple", tint: "#FFE8E3" } as const;
const BANANA = { art: "banana", tint: "#FFF6D6" } as const;
const BOTTLE = { art: "bottle", tint: "#E6F6EA" } as const;

export const PARTNER_SHOPS: PartnerShop[] = [
  {
    id: "marlow-bakery",
    category: "Bakery",
    name: "Marlow Bakery",
    off_pct: 15,
    ...BREAD,
    distance: "0.1 mi",
    drop: "Building drop tomorrow at 8 AM. Order by 10 PM tonight.",
    items: [
      { id: "sourdough", name: "Sourdough loaf", price_cents: 850, ...BREAD },
      { id: "croissants", name: "Croissants, 4 pack", price_cents: 1200, ...BREAD },
      { id: "cinnamon-rolls", name: "Cinnamon rolls, 4 pack", price_cents: 900, ...BREAD },
      { id: "drip-coffee", name: "Drip coffee, large", price_cents: 350, ...COFFEE },
    ],
  },
  {
    id: "green-basket",
    category: "Grocery",
    name: "Green Basket Market",
    off_pct: 10,
    ...APPLE,
    distance: "0.3 mi",
    drop: "Building drop tomorrow at 6 PM. Order by 2 PM tomorrow.",
    items: [
      { id: "honeycrisp", name: "Honeycrisp apples, 2 lb", price_cents: 599, ...APPLE },
      { id: "bananas", name: "Bananas, 1 bunch", price_cents: 189, ...BANANA },
      { id: "farm-eggs", name: "Farm eggs, 12 ct", price_cents: 649, ...EGGS },
      { id: "oat-milk", name: "Oat milk, 64 oz", price_cents: 549, ...MILK },
    ],
  },
  {
    id: "ridge-coffee",
    category: "Coffee",
    name: "Ridge Coffee Roasters",
    off_pct: 12,
    ...COFFEE,
    distance: "0.2 mi",
    drop: "Building drop tomorrow at 7:30 AM. Order by 10 PM tonight.",
    items: [
      { id: "house-blend", name: "House blend beans, 12 oz", price_cents: 1600, ...COFFEE },
      { id: "cold-brew", name: "Cold brew, 32 oz", price_cents: 1100, ...COFFEE },
      { id: "oat-latte", name: "Oat latte, large", price_cents: 625, ...MILK },
      { id: "almond-croissant", name: "Almond croissant", price_cents: 475, ...BREAD },
    ],
  },
  {
    id: "hollow-farm",
    category: "Dairy",
    name: "Hollow Farm Dairy",
    off_pct: 10,
    ...MILK,
    distance: "0.4 mi",
    drop: "Building drop Sunday at 10 AM. Order by 8 PM Saturday.",
    items: [
      { id: "whole-milk", name: "Whole milk, half gallon", price_cents: 579, ...MILK },
      { id: "greek-yogurt", name: "Greek yogurt, 32 oz", price_cents: 749, ...MILK },
      { id: "butter", name: "Cultured butter, 8 oz", price_cents: 699, ...EGGS },
      { id: "pasture-eggs", name: "Pasture-raised eggs, 12 ct", price_cents: 799, ...EGGS },
    ],
  },
  {
    id: "hudson-deli",
    category: "Deli",
    name: "Hudson Corner Deli",
    off_pct: 12,
    ...EGGS,
    distance: "0.1 mi",
    drop: "Building drop tonight at 7 PM. Order by 6 PM.",
    items: [
      { id: "egg-sandwich", name: "Egg and cheese on a roll", price_cents: 650, ...EGGS },
      { id: "turkey-hero", name: "Turkey and swiss hero", price_cents: 1295, ...BREAD },
      { id: "fruit-cup", name: "Fresh fruit cup", price_cents: 550, ...APPLE },
      { id: "iced-coffee", name: "Iced coffee, large", price_cents: 400, ...COFFEE },
    ],
  },
  {
    id: "bleecker-home",
    category: "Household",
    name: "Bleecker Home Goods",
    off_pct: 8,
    ...BOTTLE,
    distance: "0.5 mi",
    drop: "Building drop Saturday at noon. Order by 9 PM Friday.",
    items: [
      { id: "dish-soap", name: "Dish soap, 16 oz", price_cents: 449, ...BOTTLE },
      { id: "laundry", name: "Laundry detergent, 64 loads", price_cents: 1499, ...BOTTLE },
      { id: "paper-towels", name: "Paper towels, 6 rolls", price_cents: 1299, ...BOTTLE },
      { id: "sponges", name: "Sponges, 6 pack", price_cents: 549, ...BOTTLE },
    ],
  },
];
