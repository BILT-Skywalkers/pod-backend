/** Everything the app shows is integer cents: 2246 -> $22.46 */
export const usd = (cents: number) =>
  `$${Math.trunc(cents / 100).toLocaleString("en-US")}.${String(Math.abs(cents) % 100).padStart(2, "0")}`;
/** $1,284, for big headline numbers. */
export const usdWhole = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;
export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
