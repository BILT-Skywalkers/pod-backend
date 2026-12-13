/* Browse carts: every open cart in the building by date and time, or pick a time and start one */
import { useState } from "react";
import { usePay } from "../components/Pay.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { YourCarts } from "../components/YourCarts.tsx";
import { Button, ProgressBar, Screen, TopBar } from "../components/ui.tsx";
import type { Matches } from "../lib/api.ts";
import { closes, usd } from "../lib/format.ts";
import { useLivePods } from "../lib/live.ts";
import { useApi } from "../lib/useApi.ts";

// Dates here are plain calendar days ("2026-12-14") from the server, so they're read as UTC and never shift.
const utc = (date: string) => new Date(`${date}T12:00:00Z`);
const show = (date: string, o: Intl.DateTimeFormatOptions) =>
  utc(date).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
const plus = (date: string, n: number) => new Date(utc(date).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const clock = (t: string) => {
  const [h = 0, m = 0] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

function Calendar({ days, date, pick }: { days: string[]; date: string; pick: (d: string) => void }) {
  const first = plus(days[0]!, -utc(days[0]!).getUTCDay());
  const last = days.at(-1)!;
  const cells: string[] = [];
  for (let d = first; d <= last || cells.length % 7; d = plus(d, 1)) cells.push(d);
  const months = [...new Set([days[0]!, last].map((d) => show(d, { month: "long", year: "numeric" })))];
  return (
    <div className="calendar" role="group" aria-label="Date">
      <div className="calendar__month">{months.join(" to ")}</div>
      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
        <span key={d} className="calendar__head" aria-hidden="true">
          {d}
        </span>
      ))}
      {cells.map((d) => (
        <button
          key={d}
          type="button"
          className={`calendar__day ${d === date ? "is-picked" : ""}`}
          disabled={!days.includes(d)}
          aria-pressed={d === date}
          aria-label={show(d, { weekday: "long", month: "long", day: "numeric" })}
          onClick={() => pick(d)}
        >
          {utc(d).getUTCDate()}
        </button>
      ))}
    </div>
  );
}

export function BrowseCarts() {
  const { data: m, error, load } = useApi<Matches>("/cart/matches", 5_000);
  useLivePods(m ? [...m.browse.carts, ...m.yours].map((c) => c.pod_id) : [], load);
  const [problem, setProblem] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [picked, setPicked] = useState<{ date?: string; time?: string }>({});
  const { start, busy, sheet } = usePay((message) => {
    setProblem(message);
    void load();
  });
  if (!m)
    return (
      <Screen label="Browse carts" className="scr--pad">
        <TopBar back="/cart/whole" backLabel="Back to Make a whole" title="Browse carts" />
        <Loading error={error} retry={load} />
      </Screen>
    );

  const pay = (path: string, body: object, amount_cents: number) => {
    if (busy) return;
    setProblem(null);
    void start({
      path,
      body,
      amount_cents,
      title: `Your ${usd(m.cart_subtotal_cents)} order`,
      detail: "Building cart",
      was_cents: m.alone.total_cents,
    });
  };
  const addTo = (y: Matches["yours"][number]) => {
    if (busy || !y.add) return;
    setProblem(null);
    void start({
      path: "/cart/add-to-mine",
      body: { pod_id: y.pod_id },
      amount_cents: y.add.pay_cents,
      detail: `Your cart, ${y.window}`,
      title: "Your groceries, old and new",
    });
  };
  const { carts, days, you_pay_cents } = m.browse;
  const day = days.find((d) => d.date === picked.date) ?? days[0];
  const time = day?.times.find((t) => t === picked.time) ?? day?.times[0];
  // A neighbor may already have a cart for that time. Then this joins it, at that cart's price.
  const there = carts.find((c) => c.starts === `${day?.date}T${time}`);
  const choosing = planning || !carts.length;

  return (
    <Screen label="Browse carts" className="scr--pad" overlay={sheet}>
      <TopBar back="/cart/whole" backLabel="Back to Make a whole" title="Browse carts" />
      <div style={{ marginTop: 8, fontSize: 15, lineHeight: 1.45, color: "#6B6B6B" }}>
        {carts.length
          ? `Your order is ${usd(m.cart_subtotal_cents)}. Add it to the cart that suits you.`
          : "No carts are open in your building. Pick when you'd like your groceries, and neighbors can join you."}
      </div>
      {problem && (
        <div style={{ marginTop: 12 }}>
          <Notice>{problem}</Notice>
        </div>
      )}
      <YourCarts carts={m.yours} busy={busy} onAdd={addTo} />
      {carts.map((c) => (
        <section key={c.pod_id} className="card open-cart" aria-label={`${c.delivery.day}, ${c.delivery.hours}`}>
          <div className="open-cart__top">
            <div>
              <div className="t2">{c.delivery.day}</div>
              <div style={{ marginTop: 2, fontSize: 15 }}>{c.delivery.hours}</div>
            </div>
            <span className="sub">{closes(c.closes_at, c.closes_in_s)}</span>
          </div>
          <ProgressBar
            percent={Math.min(100, (100 * c.total_cents) / c.minimum_cents)}
            height={6}
            color="#FFD60A"
            label="Progress to the minimum"
          />
          <div className="sub open-cart__row">
            <span>{usd(c.total_cents)} in cart</span>
            <span>{c.needed_cents ? `${usd(c.needed_cents)} to go` : "Minimum reached, still open"}</span>
          </div>
          <Button
            variant="dark"
            size="md"
            disabled={busy}
            onClick={() => pay("/cart/make-whole", { pod_id: c.pod_id }, c.you_pay_cents)}
          >
            Add my order, {usd(c.you_pay_cents)}
          </Button>
        </section>
      ))}

      {!choosing && (
        <Button variant="outline" style={{ margin: "16px 0 24px" }} onClick={() => setPlanning(true)}>
          Start a separate cart for another time
        </Button>
      )}
      {choosing && day && time && (
        <section className="plan" aria-label="Pick a date and time">
          <h2 className="section-label">{carts.length ? "Start a separate cart" : "Pick a date and time"}</h2>
          <Calendar days={days.map((d) => d.date)} date={day.date} pick={(date) => setPicked({ ...picked, date })} />
          <label className="plan__time">
            <span>Delivery starts at</span>
            <select value={time} onChange={(e) => setPicked({ date: day.date, time: e.target.value })}>
              {day.times.map((t) => (
                <option key={t} value={t}>
                  {clock(t)}
                </option>
              ))}
            </select>
          </label>
          <p className="sub" style={{ margin: "0 0 14px", lineHeight: 1.45 }}>
            {carts.length > 0 && "The carts above keep their own times. "}Neighbors can join until an hour before. If
            the cart doesn't reach $35.00 by then, you aren't charged.
          </p>
          <Button
            variant="yellow"
            disabled={busy}
            onClick={() =>
              there
                ? pay("/cart/make-whole", { pod_id: there.pod_id }, there.you_pay_cents)
                : pay("/cart/schedule", { window: `${day.date}T${time}` }, you_pay_cents)
            }
          >
            {busy
              ? "One moment…"
              : `${there ? "Join the cart" : "Start a cart"} for ${show(day.date, { weekday: "short", month: "short", day: "numeric" })}, ${clock(time)}`}
          </Button>
        </section>
      )}
    </Screen>
  );
}
