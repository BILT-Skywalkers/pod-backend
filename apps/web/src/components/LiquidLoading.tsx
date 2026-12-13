import { useId, type CSSProperties } from "react";
import { createPortal } from "react-dom";

/*
 * Loading: liquid.
 * Yellow rises up the screen like liquid while the d drains from yellow to white,
 * then it flows back down and the d fills up again. Loops until unmounted.
 *
 * Everything is drawn in a 390 x 844 box that scales to cover the screen
 * (preserveAspectRatio "slice"), so the logo always stays centered.
 * Styles are in styles/liquid.css. Reduced motion: a still white screen with a yellow d.
 */

const INK = "#111111";
const YELLOW = "#FFD60A";
const WHITE = "#FFFFFF";

const VIEW_W = 390;
const VIEW_H = 844;

/** Logo geometry, in the logo's own 224 x 236 units. */
const LOGO = { w: 224, h: 236, dCx: 168, cy: 118, r: 40, stroke: 16 } as const;

const LOGO_WIDTH = 180; // on-screen width of the logo, in view units
const SCALE = LOGO_WIDTH / LOGO.w;
const CENTER = { x: VIEW_W / 2, y: VIEW_H / 2 };
const ORIGIN = { x: CENTER.x - (LOGO.w / 2) * SCALE, y: CENTER.y - LOGO.cy * SCALE };
const D = { x: CENTER.x + (LOGO.dCx - LOGO.w / 2) * SCALE, y: CENTER.y, r: LOGO.r * SCALE };

/** Liquid surface: 12 gentle waves across twice the screen width, filled down to well past the bottom. */
const WAVE_PERIOD = VIEW_W / 3; // 130, divides the screen width so the scroll loops seamlessly
const WAVE_AMPLITUDE = 9;
const WAVE_PATH =
  "M0 0 " +
  Array.from(
    { length: 12 },
    (_, i) => `q ${WAVE_PERIOD / 4} ${i % 2 === 0 ? -WAVE_AMPLITUDE : WAVE_AMPLITUDE} ${WAVE_PERIOD / 2} 0`,
  ).join(" ") +
  " V1000 H0 Z";

/** Liquid levels: the screen goes from empty (below the bottom edge) to full (above the top). */
const SCREEN_EMPTY = VIEW_H + 26;
const SCREEN_FULL = -30;
/** The d goes from full (surface above the ring) to drained (surface below it). */
const D_FULL = D.y - D.r - 14;
const D_EMPTY = D.y + D.r + 14;

function PodMarkStrokes() {
  return (
    <g
      transform={`translate(${ORIGIN.x} ${ORIGIN.y}) scale(${SCALE})`}
      fill="none"
      stroke={INK}
      strokeWidth={LOGO.stroke}
      strokeLinecap="round"
    >
      <circle cx="56" cy="118" r="40" />
      <circle cx="112" cy="118" r="40" />
      <circle cx="168" cy="118" r="40" />
      <path d="M16 118V218" />
      <path d="M208 118V18" />
    </g>
  );
}

/**
 * Covers the whole phone screen while Pod loads. An optional caption sits under the logo.
 * `portal` draws it over the whole phone screen even from inside a sheet (used while paying).
 */
export function LiquidLoading({
  label = "Pod is loading",
  caption,
  portal = false,
}: {
  label?: string;
  caption?: string;
  portal?: boolean;
}) {
  const clipId = `pod-d-${useId().replace(/:/g, "")}`;

  const screen = (
    <div className="liquid" role="status" aria-live="polite" aria-label={caption ?? label}>
      <svg
        className="liquid__svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        style={
          {
            "--screen-empty": `${SCREEN_EMPTY}px`,
            "--screen-full": `${SCREEN_FULL}px`,
            "--d-full": `${D_FULL}px`,
            "--d-empty": `${D_EMPTY}px`,
            "--wave-shift": `${-VIEW_W}px`,
          } as CSSProperties
        }
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx={D.x} cy={D.y} r={D.r} />
          </clipPath>
        </defs>

        {/* Screen: white, with yellow liquid rising and falling */}
        <rect width={VIEW_W} height={VIEW_H} fill={WHITE} />
        <g className="liquid__screen-level">
          <path className="liquid__wave" d={WAVE_PATH} fill={YELLOW} />
        </g>

        {/* The d: drains while the screen fills, fills while the screen drains */}
        <g clipPath={`url(#${clipId})`}>
          <rect x={D.x - D.r} y={D.y - D.r} width={D.r * 2} height={D.r * 2} fill={WHITE} />
          <g className="liquid__d-level">
            <path className="liquid__wave liquid__wave--d" d={WAVE_PATH} fill={YELLOW} />
          </g>
        </g>

        <PodMarkStrokes />
      </svg>
      {caption && <p className="liquid__caption">{caption}</p>}
    </div>
  );
  if (!portal) return screen;
  const target = typeof document === "undefined" ? null : (document.querySelector(".device__screen") ?? document.body);
  return target ? createPortal(screen, target) : screen;
}
