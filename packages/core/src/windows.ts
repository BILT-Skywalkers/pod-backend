import type { Pod, Slot } from "./types.ts";

const TZ = "America/New_York";
const parts = (d: Date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      timeZoneName: "longOffset",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  ) as Record<"year" | "month" | "day" | "weekday" | "timeZoneName", string>;

/** A New York wall-clock time ("2026-12-14", "18:30") as an instant. */
function wall(date: string, time: string): Date {
  const offset = parts(new Date(`${date}T12:00:00Z`)).timeZoneName.replace("GMT", "") || "+00:00";
  return new Date(`${date}T${time}:00${offset}`);
}
export interface DeliveryWindow {
  id: string;
  label: string;
  slot: Slot;
  window_start: string;
  window_end: string;
  closes_at: string;
}
export const NEXT_WINDOW = "next";
const clock = (d: Date) =>
  d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "");
const between = (a: string, b: string) => `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`;
const hourOf = (d: Date) => Number(d.toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }));
const slotOf = (hour: number): Slot => (hour >= 17 || hour < 5 ? "evening" : hour < 11 ? "morning" : "midday");
const HOUR = 3_600_000;

/** When a cart is delivered, with its date: { day: "Sun, Dec 13", hours: "10 AM to 12 PM" }. */
export const deliveryTime = (p: Pick<Pod, "window_start" | "window_end">) => {
  const start = new Date(p.window_start);
  return {
    day: start.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }),
    hours: between(clock(start), clock(new Date(p.window_end))),
  };
};

/** A cart's start in the form members pick times in: "2026-12-14T18:30". */
export const startId = (p: Pick<Pod, "window_start">) => {
  const d = new Date(p.window_start);
  const { year, month, day } = parts(d);
  const time = d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${year}-${month}-${day}T${time}`;
};

/** Card holds expire, so a cart can't be planned further ahead than this. */
const DAYS_AHEAD = 6;
const TIMES = Array.from({ length: 27 }, (_, i) => `${String(8 + (i >> 1)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const closing = (start: Date) => new Date(start.getTime() - HOUR);
/** The days and start times a member can pick for a cart of their own. Each leaves at least 15 minutes to join. */
export function pickableTimes(now: Date): { date: string; times: string[] }[] {
  const today = parts(now);
  const noon = Date.parse(`${today.year}-${today.month}-${today.day}T12:00:00Z`);
  return Array.from({ length: DAYS_AHEAD + 1 }, (_, n) => {
    const date = new Date(noon + n * 86_400_000).toISOString().slice(0, 10);
    return { date, times: TIMES.filter((t) => closing(wall(date, t)).getTime() - now.getTime() >= 15 * 60_000) };
  }).filter((d) => d.times.length);
}
/** A window a member picked, such as "2026-12-14T18:30". Null if it isn't one of the times on offer. */
export function pickedWindow(now: Date, id: string): DeliveryWindow | null {
  const [date = "", time = ""] = id.split("T");
  if (!pickableTimes(now).some((d) => d.date === date && d.times.includes(time))) return null;
  const start = wall(date, time);
  const w = { window_start: start.toISOString(), window_end: new Date(start.getTime() + HOUR).toISOString() };
  const { day, hours } = deliveryTime(w);
  return { id, label: `${day}, ${hours}`, slot: slotOf(hourOf(start)), ...w, closes_at: closing(start).toISOString() };
}

/**
 * The cart a neighbor can start right now. It stays open for `minutes`, so others can join even past the minimum,
 * then goes to the store as one order. Delivery is an hour long and starts within about an hour of closing.
 */
export function nextWindow(now: Date, minutes: number): DeliveryWindow {
  const closes = new Date(now.getTime() + minutes * 60_000);
  const quarter = 15 * 60_000;
  const start = new Date((Math.floor((closes.getTime() + 45 * 60_000) / quarter) + 1) * quarter);
  const end = new Date(start.getTime() + HOUR);
  const hour = hourOf(start);
  const sameDay = parts(start).day === parts(now).day;
  return {
    id: NEXT_WINDOW,
    label: `${!sameDay ? "Tomorrow" : hour >= 17 ? "Tonight" : "Today"}, ${between(clock(start), clock(end))}`,
    slot: slotOf(hour),
    window_start: start.toISOString(),
    window_end: end.toISOString(),
    closes_at: closes.toISOString(),
  };
}
export const sameWindow = (p: Pod, w: DeliveryWindow) => Date.parse(p.window_start) === Date.parse(w.window_start);
