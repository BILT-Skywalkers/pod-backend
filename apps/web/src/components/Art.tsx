/*
 * Flat product illustrations (40×40 grid, #111 1.6px outline) from the canvas,
 * plus brand-card illustrations drawn in the same style. Brand cards show a
 * real photo instead when one is supplied in data.ts (see README).
 */
import type { ReactNode } from "react";

export type ArtKey =
  | "milk"
  | "banana"
  | "eggs"
  | "coffee"
  | "apple"
  | "bread"
  | "bottle"
  | "lipstick"
  | "tee"
  | "sneaker"
  | "knit"
  | "wave"
  | "ticket"
  | "wallet";

const S = { stroke: "#111", strokeWidth: 1.6 } as const;

const ART: Record<ArtKey, ReactNode> = {
  milk: (
    <>
      <path d="M13 13l3-6h8l3 6v21H13z" fill="#fff" {...S} strokeLinejoin="round" />
      <rect x="13" y="19" width="14" height="8" fill="#5B8CFF" />
    </>
  ),
  banana: (
    <path
      d="M8 23c6 9 19 9 24-6 1-3-1-4-2-2-4 9-13 10-20 5-1-1-3 0-2 3z"
      fill="#FFD23F"
      {...S}
      strokeLinejoin="round"
    />
  ),
  eggs: (
    <>
      <ellipse cx="15" cy="19" rx="5" ry="6.5" fill="#fff" {...S} />
      <ellipse cx="25" cy="19" rx="5" ry="6.5" fill="#fff" {...S} />
      <path d="M6 23h28l-2.5 8h-23z" fill="#C9A27E" {...S} strokeLinejoin="round" />
    </>
  ),
  coffee: (
    <>
      <path d="M12 8h16l2 26H10z" fill="#7A4A2A" {...S} strokeLinejoin="round" />
      <rect x="15" y="16" width="10" height="8" rx="1" fill="#F4E3C3" />
    </>
  ),
  apple: (
    <>
      <path d="M20 13c-6-4-13 0-12 8 1 9 6 13 12 11 6 2 11-2 12-11 1-8-6-12-12-8z" fill="#FF5A45" {...S} />
      <path d="M20 13c0-3 2-5 4-6" {...S} fill="none" />
    </>
  ),
  bread: (
    <path
      d="M8 18c0-6 6-9 12-9s12 3 12 9c0 2-2 3-3 3v10H11V21c-1 0-3-1-3-3z"
      fill="#E3A75A"
      {...S}
      strokeLinejoin="round"
    />
  ),
  bottle: (
    <>
      <rect x="12" y="7" width="16" height="27" rx="3" fill="#fff" {...S} />
      <rect x="12" y="15" width="16" height="9" fill="#5FCB7A" />
    </>
  ),
  /* Brand-card art, same hand as the grocery set */
  lipstick: (
    <>
      <path d="M16.5 15V9.5l7-3.5V15z" fill="#E0475B" {...S} strokeLinejoin="round" />
      <rect x="15.5" y="15" width="9" height="6" fill="#E7C27A" {...S} />
      <rect x="14" y="21" width="12" height="13" rx="1.5" fill="#2B2B2B" {...S} />
    </>
  ),
  tee: (
    <path
      d="M14 7l-7 4 3 6 3-1.5V33h14V15.5l3 1.5 3-6-7-4c-1 2.5-3 3.5-6 3.5S15 9.5 14 7z"
      fill="#4A78C8"
      {...S}
      strokeLinejoin="round"
    />
  ),
  sneaker: (
    <>
      <path d="M5 29c0-4 1-8 3-10l6-1 3 3c3 2 8 3 12 4 4 1 6 3 6 5v1H5z" fill="#fff" {...S} strokeLinejoin="round" />
      <path d="M5 29h30v3H5z" fill="#111" {...S} strokeLinejoin="round" />
      <path d="M15 22l2-1.5M18 24l2-1.5" {...S} fill="none" strokeLinecap="round" />
    </>
  ),
  knit: (
    <>
      <rect x="7" y="22" width="26" height="9" rx="2" fill="#F4F0E8" {...S} />
      <rect x="9" y="13" width="22" height="9" rx="2" fill="#E2554A" {...S} />
      <path d="M12 26h16M13 17h14" stroke="#111" strokeWidth={1.2} strokeDasharray="2 2" />
    </>
  ),
  wave: (
    <>
      <circle cx="27" cy="14" r="5" fill="#FFB547" {...S} />
      <path d="M5 26c4-4 7-4 10 0s6 4 10 0 7-4 10 0v7H5z" fill="#3FA7D6" {...S} strokeLinejoin="round" />
    </>
  ),
  wallet: (
    <>
      <rect x="7" y="12" width="26" height="18" rx="3" fill="#B8774A" {...S} />
      <path d="M7 17h26" {...S} fill="none" />
      <rect x="24" y="19" width="9" height="6" rx="1.5" fill="#E9C9A6" {...S} />
    </>
  ),
  ticket: (
    <path d="M6 12h28v5a3 3 0 0 0 0 6v5H6v-5a3 3 0 0 0 0-6zM22 12v16" fill="#8E6CE0" {...S} strokeLinejoin="round" />
  ),
};

export function Art({ name, size }: { name: ArtKey; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {ART[name]}
    </svg>
  );
}

/** A rounded tinted tile with art centered in it. */
export function ArtTile({
  name,
  tint,
  box,
  art,
  radius,
  className,
  children,
}: {
  name: ArtKey;
  tint: string;
  box: number;
  art: number;
  radius: number;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={`art-tile ${className ?? ""}`}
      style={{ width: box, height: box, borderRadius: radius, background: tint }}
    >
      <Art name={name} size={art} />
      {children}
    </div>
  );
}
