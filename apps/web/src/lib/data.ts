/* Sample building deals: what pooling a brand order could look like. The screen labels them as samples. */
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
