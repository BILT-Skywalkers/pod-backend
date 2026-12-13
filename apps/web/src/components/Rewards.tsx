import { useEffect, useState, type CSSProperties } from "react";
import { usd } from "../lib/format.ts";

const COINS = 10;
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts up from zero once, while the coins land. */
function useCountUp(to: number, after: number, ms: number) {
  const [n, setN] = useState(() => (still() ? to : 0));
  useEffect(() => {
    if (still()) return setN(to);
    let frame = 0;
    const from = performance.now() + after;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - from) / ms));
      setN(Math.round(to * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, after, ms]);
  return n;
}

const Star = () => (
  <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#FFD60A" stroke="#111111" strokeWidth="1.5" />
    <path
      d="M12 6l1.8 3.8 4.1.5-3 2.9.8 4.1L12 15.3l-3.7 2 .8-4.1-3-2.9 4.1-.5z"
      fill="#111111"
      strokeLinejoin="round"
    />
  </svg>
);

/** What the order gets you: Bilt points, with coins dropping in, and what sharing saved. The points are an estimate. */
export function Rewards({ points, saved_cents }: { points: number; saved_cents: number }) {
  const shown = useCountUp(points, 500, 1_100);
  const saved = useCountUp(saved_cents, 900, 900);
  if (points <= 0) return null;
  return (
    <section
      className="rewards"
      aria-label={`You'd earn ${points} Bilt points${saved_cents > 0 ? `, and you saved ${usd(saved_cents)}` : ""}`}
    >
      <div className="rewards__main" aria-hidden="true">
        <span className="rewards__badge">
          <Star />
          {Array.from({ length: COINS }, (_, i) => (
            <span
              key={i}
              className="rewards__coin"
              style={
                {
                  "--x": `${Math.round(Math.cos((i / COINS) * 2 * Math.PI) * (70 + (i % 3) * 26))}px`,
                  "--y": `${Math.round(Math.sin((i / COINS) * 2 * Math.PI) * (44 + (i % 2) * 22))}px`,
                  animationDelay: `${300 + i * 90}ms`,
                } as CSSProperties
              }
            >
              <Star />
            </span>
          ))}
        </span>
        <span className="rewards__points">
          <strong>+{shown}</strong>
          <span>Bilt points</span>
        </span>
        {saved_cents > 0 && (
          <span className="rewards__saved">
            <strong>{usd(saved)}</strong>
            <span>saved by sharing</span>
          </span>
        )}
      </div>
      <p>1 point for every $1 you pay. This is an estimate: Pod isn't connected to Bilt Rewards yet.</p>
    </section>
  );
}
