import { useCallback, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { api, type Product } from "./api.ts";
import { PHOTOS } from "./photos.ts";

export const usd = (cents: number) =>
  `$${Math.trunc(cents / 100).toLocaleString("en-US")}.${String(Math.abs(cents) % 100).padStart(2, "0")}`;
export const go = (path: string) => void (location.hash = path);

/** Loads on mount, and again every `pollMs` if set. Keeps showing old data if a refresh fails. */
export function useApi<T>(path: string, pollMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api<T>(path).then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [path],
  );
  useEffect(() => {
    void load();
    if (!pollMs) return;
    const t = setInterval(() => document.visibilityState === "visible" && void load(), pollMs);
    return () => clearInterval(t);
  }, [load, pollMs]);
  return { data, setData, error, load };
}

const S = { fill: "none", stroke: "#111", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ART: Record<string, ReactNode> = {
  milk: (
    <>
      <path {...S} fill="#fff" d="M17 8h14v6l4 7v19H13V21l4-7z" />
      <path fill="#4c74f0" d="M14 25h20v9H14z" />
    </>
  ),
  banana: <path {...S} fill="#f5d748" d="M9 16c2 13 14 20 28 15 2-1 3-4 1-5-9 2-19-2-24-12-2-3-6-1-5 2z" />,
  eggs: (
    <>
      <path {...S} fill="#fff" d="M12 27c0-7 3-12 7-12s7 5 7 12M23 27c0-7 3-12 7-12s7 5 7 12" />
      <path {...S} fill="#d8b48a" d="M8 27h32l-4 9H12z" />
    </>
  ),
  coffee: (
    <>
      <path {...S} fill="#6b4430" d="M15 10h18l3 28H12z" />
      <path fill="#f3e6d3" d="M18 20h12v9H18z" />
    </>
  ),
  produce: (
    <>
      <path
        {...S}
        fill="#ee5a4a"
        d="M24 17c-5-4-14-2-14 8 0 8 6 14 10 14 2 0 3-1 4-1s2 1 4 1c4 0 10-6 10-14 0-10-9-12-14-8z"
      />
      <path {...S} d="M24 17c0-4 2-7 5-8" />
    </>
  ),
  bakery: <path {...S} fill="#d9a767" d="M12 13h24c7 0 7 9 2 11v14H10V24c-5-2-5-11 2-11z" />,
  household: (
    <>
      <rect {...S} fill="#fff" x="14" y="9" width="20" height="30" rx="4" />
      <path fill="#69bd7b" d="M15 18h18v11H15z" />
    </>
  ),
  pantry: (
    <>
      <rect {...S} fill="#fff" x="13" y="14" width="22" height="25" rx="3" />
      <path {...S} fill="#e08a3c" d="M15 9h18v5H15zM13 22h22v9H13z" />
    </>
  ),
  drinks: (
    <>
      <path {...S} fill="#fff" d="M14 14h20l-3 25H17z" />
      <path fill="#58b8d8" d="M16 22h16l-2 16H18z" />
      <path {...S} d="M24 14l3-7h5" />
    </>
  ),
  snacks: (
    <>
      <path {...S} fill="#f08c4a" d="M13 9h22l-2 30H15z" />
      <circle cx="24" cy="24" r="6" fill="#fff" />
    </>
  ),
  frozen: <path {...S} stroke="#4a8fd0" d="M24 8v32M10 16l28 16M38 16L10 32M20 11l4 4 4-4M20 37l4-4 4 4" />,
};
ART.dairy = ART.milk;
const TINT: Record<string, string> = {
  produce: "#fbe6e3",
  dairy: "#e6ecfc",
  bakery: "#f5ecdc",
  household: "#e5f4e8",
  pantry: "#f0e6dd",
  drinks: "#e2f3f8",
  snacks: "#fdebdf",
  frozen: "#e4effa",
  banana: "#fcf4d4",
  eggs: "#f5ece6",
  coffee: "#eee4dc",
};
export function Art({
  icon,
  category,
  product_id,
  className = "",
}: {
  icon: string;
  category: string;
  product_id?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={`grid place-items-center overflow-hidden rounded-xl ${className}`}
      style={{ background: TINT[icon] ?? TINT[category] ?? "#f3f3f3" }}
    >
      {product_id && PHOTOS.has(product_id) ? (
        <img src={`/products/${product_id}.webp`} alt="" loading="lazy" className="size-4/5 object-contain" />
      ) : (
        <svg viewBox="0 0 48 48" className="size-1/2 min-h-7 min-w-7">
          {ART[icon] ?? ART[category]}
        </svg>
      )}
    </span>
  );
}
export function Logo({ className = "", accent = "#f5d748" }: { className?: string; accent?: string }) {
  return (
    <svg
      viewBox="0 0 86 84"
      className={className}
      role="img"
      aria-label="pod"
      fill="none"
      stroke="currentColor"
      strokeWidth="7"
      strokeLinecap="round"
    >
      <path d="M46 31a14 14 0 0 1 0 22 14 14 0 0 1 0-22z" fill={accent} stroke="none" transform="translate(9)" />
      <circle cx="21" cy="42" r="14" />
      <circle cx="43" cy="42" r="14" />
      <circle cx="65" cy="42" r="14" />
      <path d="M7 42v36M79 42V6" />
    </svg>
  );
}
const I: Record<string, ReactNode> = {
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  savings: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9c-1-2-6-2-6 .5s6 1.5 6 4.5-5 3-6 .5M12 6v12" />
    </>
  ),
  orders: <path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" />,
  account: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-5 4-7 8-7s7 2 8 7" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M16 16l4 4" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  calendar: <path d="M4 6h16v14H4zM4 11h16M8 3v5M16 3v5" />,
};
export const Icon = ({ name, className = "size-6" }: { name: string; className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {I[name]}
  </svg>
);

export function Button({
  tone = "sun",
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "sun" | "ink" | "line" }) {
  const tones = {
    sun: "bg-sun text-ink",
    ink: "bg-ink text-white",
    line: "border border-neutral-200 bg-white text-ink",
  };
  return (
    <button
      {...p}
      className={`min-h-13 w-full rounded-2xl px-4 font-semibold transition active:scale-[.99] disabled:opacity-50 ${tones[tone]} ${className}`}
    />
  );
}
export const Notice = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
    {children}
  </p>
);
export function Loading({ error, retry }: { error: string | null; retry: () => void }) {
  if (!error)
    return (
      <p className="p-10 text-center text-neutral-500" role="status">
        Loading…
      </p>
    );
  return (
    <div className="space-y-3 p-6">
      <Notice>{error}</Notice>
      <Button tone="line" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
export const Header = ({ title, back }: { title: string; back: string }) => (
  <header className="relative grid h-14 place-items-center">
    <button aria-label="Back" onClick={() => go(back)} className="absolute left-2 grid size-11 place-items-center">
      <Icon name="back" />
    </button>
    <h1 className="font-semibold">{title}</h1>
  </header>
);
export function Stepper({ name, qty, onChange }: { name: string; qty: number; onChange: (n: number) => void }) {
  const b = "grid h-10 w-9 place-items-center text-lg";
  return (
    <div className="flex items-center rounded-xl border border-neutral-200">
      <button className={b} aria-label={`Remove one ${name}`} onClick={() => onChange(qty - 1)}>
        −
      </button>
      <span className="min-w-5 text-center text-sm font-medium tabular-nums" aria-label={`${qty} in cart`}>
        {qty}
      </span>
      <button className={b} aria-label={`Add one ${name}`} onClick={() => onChange(qty + 1)}>
        +
      </button>
    </div>
  );
}
export function ProductTile({ p, qty, onAdd }: { p: Product; qty: number; onAdd: () => void }) {
  return (
    <div>
      <div className="relative">
        <Art product_id={p.product_id} icon={p.icon} category={p.category} className="aspect-[10/9] w-full" />
        <button
          onClick={onAdd}
          aria-label={`Add ${p.name}${qty ? `, ${qty} in cart` : ""}`}
          className="absolute right-1 bottom-1 grid size-11 place-items-center"
        >
          <span
            className={`grid size-8 place-items-center rounded-full text-sm font-semibold ${qty ? "bg-ink text-white" : "bg-white shadow"}`}
          >
            {qty || "+"}
          </span>
        </button>
      </div>
      <p className="mt-2 text-sm font-semibold tabular-nums">{usd(p.price_cents)}</p>
      <p className="text-sm leading-tight">{p.name}</p>
      <p className="text-xs text-neutral-500">{p.size}</p>
    </div>
  );
}
