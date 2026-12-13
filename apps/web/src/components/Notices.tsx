/* In-app notifications about the member's own orders, on whichever screen they're on */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, type MyPods, type Order } from "../lib/api.ts";
import { usd } from "../lib/format.ts";

type Notice = { pod_id: string; title: string; body: string };
type Seen = Record<string, { full: boolean }>;
const KEY = "pod.waiting";
const read = (): Seen => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
};

/** What to say about an order that just stopped waiting, or null while there's nothing to say. */
export function outcome({
  pod,
  share,
  dropoff,
  brand,
}: Pick<Order, "pod" | "share" | "dropoff" | "brand">): Notice | null {
  const say = (title: string, body: string) => ({ pod_id: pod.pod_id, title, body });
  if (share.state === "REFUNDED")
    return say(
      "You've been refunded",
      `The order couldn't be placed. ${usd(share.refunded_cents)} is on its way back.`,
    );
  if (share.state === "RELEASED")
    return say(
      brand ? `Your ${brand.name} order didn't go ahead` : "Your cart didn't go ahead",
      `You weren't charged. Your ${brand ? `items are back in your ${brand.name} bag` : "groceries are back in your cart"}.`,
    );
  if (pod.status === "CONFIRMED" && (share.state === "CHARGED" || share.state === "PARTLY_REFUNDED"))
    return brand
      ? say(`Your ${brand.name} order is placed`, `${usd(share.pay_cents)} paid in Pod.`)
      : say("Your groceries are ordered", `${pod.window}. Bag ${share.bag_no ?? ""} at the ${dropoff.toLowerCase()}.`);
  return null;
}

export function Notices() {
  const { pathname } = useLocation();
  const active = pathname !== "/" && !pathname.startsWith("/sign-in");
  const [shown, setShown] = useState<Notice | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!active) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      if (busy.current) return;
      busy.current = true;
      const seen = read();
      try {
        const { pods } = await api<MyPods>("/pods/mine");
        for (const { pod, share } of pods) {
          if (pod.status === "CONFIRMED" || share.state === "OPEN" || share.state === "RETRY") continue;
          const full = pod.minimum_cents > 0 && pod.needed_cents === 0;
          if (full && seen[pod.pod_id]?.full === false && pod.status === "OPEN")
            setShown({
              pod_id: pod.pod_id,
              title: `Your cart reached ${usd(pod.minimum_cents)}`,
              body: "It's going ahead. Neighbors can still join until it closes.",
            });
          seen[pod.pod_id] = { full };
        }
        const moving = new Set(pods.filter((p) => p.pod.status !== "CONFIRMED").map((p) => p.pod.pod_id));
        for (const id of Object.keys(seen).filter((x) => !moving.has(x))) {
          const o = await api<Order>(`/orders/${encodeURIComponent(id)}`).catch((e) => {
            if (e?.status === 404 || e?.code === "not_found") delete seen[id];
            return null;
          });
          const news = o && outcome(o);
          if (!news) continue;
          setShown(news);
          delete seen[id];
        }
        localStorage.setItem(KEY, JSON.stringify(seen));
      } catch {
        // The screen itself reports connection and sign-in problems.
      } finally {
        busy.current = false;
      }
      // Only someone waiting on a cart needs to keep asking.
      if (!stop && Object.keys(seen).length) timer = setTimeout(check, 4_000);
    };
    void check();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [active, pathname]);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), 12_000);
    return () => clearTimeout(t);
  }, [shown]);

  return (
    <div className="notice-slot" role="status">
      {shown && active && (
        <div className="notice-card">
          <Link to={`/orders/${shown.pod_id}`} onClick={() => setShown(null)}>
            <strong>{shown.title}</strong>
            <span>{shown.body}</span>
          </Link>
          <button type="button" aria-label="Dismiss" onClick={() => setShown(null)}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
