import { expect, it } from "vitest";
import type { BrandProduct } from "../packages/core/src/index.ts";
import { summary } from "./brands.ts";

it("tells the ranking step what a product is when its name doesn't", () => {
  const p = {
    name: "Slim Sleeve",
    source_url: "https://bellroy.com/products/slim-sleeve-wallet?color=black",
    options: [{ id: "1", label: "Black", price_cents: 8900, in_stock: true }],
  } as BrandProduct;
  expect(summary(p)).toBe("Slim Sleeve (slim sleeve wallet), $89.00, Black");
});
