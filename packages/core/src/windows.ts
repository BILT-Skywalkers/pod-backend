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

/** A New York wall-clock time as an ISO string with its offset. */
function at(day: Date, hour: number): string {
  const p = parts(day);
  return `${p.year}-${p.month}-${p.day}T${String(hour).padStart(2, "0")}:00:00${p.timeZoneName.replace("GMT", "") || "+00:00"}`;
}
export interface DeliveryWindow {
  id: string;
  label: string;
  slot: Slot;
  window_start: string;
  window_end: string;
  closes_at: string;
}
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const range = (a: number, b: number) =>
  a < 12 === b < 12 ? `${a % 12 || 12} to ${hourLabel(b)}` : `${hourLabel(a)} to ${hourLabel(b)}`;

/** Windows a member can still pick. Each closes an hour before it starts, with at least 15 minutes left to join. */
export function upcomingWindows(now: Date): DeliveryWindow[] {
  const out: DeliveryWindow[] = [];
  const add = (day: Date, name: string, slot: Slot, from: number, to: number) => {
    const start = at(day, from);
    const closes = at(day, from - 1);
    if (Date.parse(closes) - now.getTime() < 15 * 60_000 || out.some((w) => w.window_start === start)) return;
    out.push({
      id: start.slice(0, 13),
      label: `${name}, ${range(from, to)}`,
      slot,
      window_start: start,
      window_end: at(day, to),
      closes_at: closes,
    });
  };
  const day = (n: number) => new Date(now.getTime() + n * 86_400_000);
  add(now, "Tonight", "evening", 20, 21);
  add(now, "Tonight", "evening", 21, 22);
  add(day(1), "Tomorrow", "morning", 8, 9);
  for (let n = 1; n <= 7; n++) {
    const name = parts(day(n)).weekday;
    if (name === "Sat" || name === "Sun") add(day(n), name, "weekend", 10, 12);
  }
  return out;
}
export const NEXT_WINDOW = "next";
const clock = (d: Date) =>
  d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "");
/**
 * The cart a neighbor can start right now. It stays open for `minutes`, so others can join even past the minimum,
 * then goes to the store as one order. Delivery is an hour long and starts within about an hour of closing.
 */
export function nextWindow(now: Date, minutes: number): DeliveryWindow {
  const closes = new Date(now.getTime() + minutes * 60_000);
  const quarter = 15 * 60_000;
  const start = new Date((Math.floor((closes.getTime() + 45 * 60_000) / quarter) + 1) * quarter);
  const end = new Date(start.getTime() + 3_600_000);
  const hour = Number(start.toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }));
  const sameDay = parts(start).day === parts(now).day;
  const [a, b] = [clock(start), clock(end)];
  return {
    id: NEXT_WINDOW,
    label: `${!sameDay ? "Tomorrow" : hour >= 17 ? "Tonight" : "Today"}, ${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`,
    slot: hour >= 17 || hour < 5 ? "evening" : hour < 11 ? "morning" : "midday",
    window_start: start.toISOString(),
    window_end: end.toISOString(),
    closes_at: closes.toISOString(),
  };
}
export const sameWindow = (p: Pod, w: DeliveryWindow) => Date.parse(p.window_start) === Date.parse(w.window_start);
