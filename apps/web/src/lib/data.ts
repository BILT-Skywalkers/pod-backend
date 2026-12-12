/*
 * Brands preview. Groceries, carts, card holds and savings come from the API;
 * brand deals have no backend yet, so these are samples and the screens say so.
 */
import type { ArtKey } from "../components/Art.tsx";

/* ---------- Brand deals ---------- */
export type BrandCategory = "Fashion" | "Beauty" | "Going out" | "Tech";

export type BrandDeal = {
  id: string;
  name: string;
  category: BrandCategory;
  offer: string;
  /** Optional photo, e.g. '/brands/sephora.jpg' in /public. Falls back to art. */
  image?: string;
  imagePosition?: string;
  art: ArtKey;
  tint: string;
} & (
  | { kind: "spend"; building: number; goal: number }
  | { kind: "seats"; booked: number; seats: number; cta: string; progressLabel: string }
);

export const BRAND_CATEGORIES: ("All" | BrandCategory)[] = ["All", "Fashion", "Beauty", "Going out", "Tech"];

export const BRAND_DEALS: BrandDeal[] = [
  {
    id: "zara",
    name: "Zara",
    category: "Fashion",
    offer: "Free shipping on $50+",
    kind: "spend",
    building: 0,
    goal: 50,
    art: "knit",
    tint: "#F8E6E3",
  },
  {
    id: "sephora",
    name: "Sephora",
    category: "Beauty",
    offer: "Free shipping at $50",
    kind: "spend",
    building: 41,
    goal: 50,
    art: "lipstick",
    tint: "#FBE3E6",
    imagePosition: "center 70%",
  },
  {
    id: "american-eagle",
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

/* ---------- Zara bag (brand flow demo) ---------- */
export const ZARA = {
  name: "Zara",
  domain: "zara.com",
  productUrl: "zara.com",
  cartUrl: "zara.com/us/en/shop/cart",
  shareLink: "zara.com/us/en/shop/cart?share=7Q2K",
  offer: "Free shipping on $50+",
  goal: 5000,
  shippingAlone: 495,
  closes: "Tomorrow, 9 PM",
  closesSentence: "closes tomorrow at 9 PM",
  item: {
    name: "Ribbed knit sweater",
    color: "Ecru",
    size: "M",
    qty: 1,
    price: 3590,
  },
};

export const zaraQuote = () => {
  const bag = ZARA.item.price * ZARA.item.qty;
  return { bag, left: Math.max(0, ZARA.goal - bag), pct: (bag / ZARA.goal) * 100 };
};
