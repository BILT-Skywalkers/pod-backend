import { expect, it } from "vitest";
import { steps } from "../../apps/web/src/components/Tracker.tsx";

const CLOSED = Date.parse("2026-12-12T19:00:00-05:00");
const at = (status: string, state: string, total_cents: number, after_s = 5) =>
  steps(
    {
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
    } as never,
    "Lobby",
    CLOSED + after_s * 1000,
  );
const done = (s: ReturnType<typeof steps>) => s.filter((x) => x.done).map((x) => x.name);

it("tracks an order from the hold to the store, then a delivery labeled as a demo", () => {
  expect(done(at("OPEN", "HELD", 2246))).toEqual(["Joined the cart"]);
  // Past the minimum the cart stays open, and nobody is charged yet.
  expect(done(at("OPEN", "HELD", 5210))).toEqual(["Joined the cart", "Minimum reached"]);
  // Charged isn't ordered: the cart only counts as locked once the one order is placed.
  expect(done(at("CHARGED", "CHARGED", 5210))).toEqual(["Joined the cart", "Minimum reached"]);
  const last = at("CONFIRMED", "CHARGED", 5210);
  expect(done(last)).toEqual(["Joined the cart", "Minimum reached", "Cart locks"]);
  expect(last[2]!.note).toBe("$24.46 charged, one order placed for the building");
  expect(done(at("CONFIRMED", "CHARGED", 5210, 35)).at(-1)).toBe("Out for delivery");
  const dropped = at("CONFIRMED", "CHARGED", 5210, 55);
  expect(dropped.every((x) => x.done)).toBe(true);
  expect(dropped.at(-1)!.note).toContain("Demo delivery");
  // Time alone never delivers an order that wasn't placed.
  expect(done(at("CHARGED", "CHARGED", 5210, 999))).toEqual(["Joined the cart", "Minimum reached"]);
});
