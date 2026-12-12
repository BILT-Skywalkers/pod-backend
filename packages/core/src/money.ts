/** Money is always an integer number of cents. Nothing in Pod does float math on dollars. */
export type Cents = number;

export function assertCents(n: number, name = "amount"): Cents {
  if (!Number.isSafeInteger(n)) throw new Error(`${name} must be an integer number of cents, got ${n}`);
  return n;
}
export const sumCents = (xs: readonly number[]): Cents => xs.reduce((a, x) => a + assertCents(x), 0);

export function formatUsd(cents: Cents): string {
  assertCents(cents);
  const abs = Math.abs(cents);
  const dollars = Math.trunc(abs / 100).toLocaleString("en-US");
  return `${cents < 0 ? "-" : ""}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}
/** Exact decimal string ("24.46") for APIs that take major units. */
export function centsToDecimal(cents: Cents): string {
  assertCents(cents);
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
/** Parses "24.46" by digits, never through a float. */
export function decimalToCents(s: string): Cents {
  const m = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/.exec(s.trim());
  if (!m) throw new Error(`not a USD amount: ${s}`);
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return assertCents(m[1] ? -cents : cents);
}
