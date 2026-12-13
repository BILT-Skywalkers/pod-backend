import { expect, it } from "vitest";
import { steps } from "../../apps/web/src/components/Tracker.tsx";

const at = (status: string, state: string, total_cents: number) =>
  steps({
    kind: "shared",
    pod: {
      status,
      total_cents,
      minimum_cents: 3500,
      needed_cents: Math.max(0, 3500 - total_cents),
      closes_at: "2026-12-12T19:00:00-05:00",
      window: "Tonight",
    },
    share: { state, pay_cents: 2446, paid_with: "card" },
  } as never);
const done = (s: ReturnType<typeof steps>) => s.filter((x) => x.done).map((x) => x.name);

it("tracks an order from the hold to the store, and never claims a delivery", () => {
  expect(done(at("OPEN", "HELD", 2246))).toEqual(["Joined the cart"]);
  // Past the minimum the cart stays open, and nobody is charged yet.
  expect(done(at("OPEN", "HELD", 5210))).toEqual(["Joined the cart", "Minimum reached"]);
  // Charged isn't ordered: the cart only counts as locked once the one order is placed.
  expect(done(at("CHARGED", "CHARGED", 5210))).toEqual(["Joined the cart", "Minimum reached"]);
  const last = at("CONFIRMED", "CHARGED", 5210);
  expect(done(last)).toEqual(["Joined the cart", "Minimum reached", "Cart locks"]);
  expect(last[2]!.note).toBe("$24.46 charged, one order placed for the building");
});
