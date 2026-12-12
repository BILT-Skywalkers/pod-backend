/* Loading splash: the mark draws itself while Pod confirms your building. */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const CYCLE_MS = 4800;
/** Leave once the last ring has filled and the caption has settled (88% of the cycle). */
const HOLD_MS = Math.round(CYCLE_MS * 0.88);

export function Splash({
  next = "/sign-in/building",
  caption = "Finding your building",
}: {
  next?: string;
  caption?: string;
}) {
  const navigate = useNavigate();

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => navigate(next, { replace: true }), reduce ? 1200 : HOLD_MS);
    return () => window.clearTimeout(t);
  }, [navigate, next]);

  return (
    <div className="splash on-dark" role="status" aria-live="polite">
      <svg
        width="230"
        height="242"
        viewBox="0 0 224 236"
        role="img"
        aria-label="Pod logo animating: a line circles the middle ring, the rings and stems draw in, and the last ring fills"
      >
        <circle className="splash-fl" cx="168" cy="118" r="40" fill="#FFFFFF" />
        <g fill="none" strokeLinecap="round" strokeWidth="16">
          <circle className="splash-sn" cx="112" cy="118" r="40" stroke="#FFD60A" pathLength={100} />
          <circle className="splash-md" cx="112" cy="118" r="40" stroke="#FFD60A" pathLength={100} />
          <circle className="splash-sl" cx="56" cy="118" r="40" stroke="#FFD60A" pathLength={100} />
          <circle className="splash-sr" cx="168" cy="118" r="40" stroke="#FFD60A" pathLength={100} />
          <path className="splash-st" d="M16 118V218" stroke="#FFD60A" pathLength={100} />
          <path className="splash-st" d="M208 118V18" stroke="#FFD60A" pathLength={100} />
        </g>
      </svg>
      <div className="splash-cp">{caption}</div>
    </div>
  );
}
