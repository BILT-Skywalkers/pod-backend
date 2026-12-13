/*
 * Pod UI kit: buttons, top bars, rows, bars, chips and the tab bar.
 * Every measurement mirrors the canvas; styles live in components.css.
 */
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { ChevronLeft, ChevronRight, TabBrands, TabHome, TabOrders, TabSavings, TabShops } from "./Icon.tsx";
import { PodLogo } from "./PodLogo.tsx";

/* ---------- Buttons ---------- */
export type ButtonVariant = "yellow" | "dark" | "outline";

type CommonButtonProps = {
  variant: ButtonVariant;
  /** 'md' is the 48px button used inside floating banners */
  size?: "lg" | "md";
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};

const btnClass = (variant: ButtonVariant, size: "lg" | "md", extra?: string) =>
  ["btn", `btn--${variant}`, size === "md" ? "btn--md" : "", extra ?? ""].filter(Boolean).join(" ");

export function ButtonLink({
  to,
  variant,
  size = "lg",
  className,
  style,
  children,
}: CommonButtonProps & { to: string }) {
  return (
    <Link to={to} className={btnClass(variant, size, className)} style={style}>
      {children}
    </Link>
  );
}

export function Button({
  variant,
  size = "lg",
  className,
  style,
  children,
  ...rest
}: CommonButtonProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "style" | "children">) {
  return (
    <button type="button" className={btnClass(variant, size, className)} style={style} {...rest}>
      {children}
    </button>
  );
}

/** Bottom-of-screen stack of actions (pushed down with margin-top: auto). */
export function ActionStack({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="action-stack" style={style}>
      {children}
    </div>
  );
}

/* ---------- Top bar ---------- */
export function BackLink({ to, label = "Back" }: { to: string; label?: string }) {
  return (
    <Link to={to} className="back" aria-label={label}>
      <ChevronLeft />
    </Link>
  );
}

export function TopBar({ back, backLabel, title }: { back: string; backLabel?: string; title?: string }) {
  return (
    <div className="topbar">
      <BackLink to={back} label={backLabel} />
      {title !== undefined ? (
        <>
          <span className="topbar__title">{title}</span>
          <span className="topbar__spacer" />
        </>
      ) : (
        <span />
      )}
    </div>
  );
}

/* ---------- Rows ---------- */
export function KeyValueRow({
  label,
  value,
  muted,
  total,
}: {
  label: ReactNode;
  value: ReactNode;
  muted?: boolean;
  total?: boolean;
}) {
  return (
    <div className={`kv ${total ? "kv--total" : ""}`}>
      <span className={muted ? "muted" : undefined}>{total ? <strong>{label}</strong> : label}</span>
      <span className={muted ? "muted" : undefined}>{total ? <strong>{value}</strong> : value}</span>
    </div>
  );
}

/** Ruled detail row: muted label left, value right. */
export function DetailRow({ label, children, compact }: { label: ReactNode; children: ReactNode; compact?: boolean }) {
  return (
    <div className={`detail-row ${compact ? "detail-row--compact" : ""}`}>
      <span className="muted">{label}</span>
      <span className="detail-row__value">{children}</span>
    </div>
  );
}

/* ---------- Bars ---------- */
export function ProgressBar({
  percent,
  color = "#111111",
  height,
  style,
  label,
}: {
  percent: number;
  color?: string;
  height: number;
  style?: CSSProperties;
  label?: string;
}) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      className="progress"
      style={{ height, borderRadius: height / 2, ...style }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={p}
      aria-label={label}
    >
      <div className="progress__fill" style={{ width: `${p}%`, background: color }} />
    </div>
  );
}

/* ---------- Pod tip (grey card with the mark) ---------- */
export function PodTip({
  logo,
  padding,
  style,
  children,
}: {
  logo: [number, number];
  padding: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div className="pod-tip" style={{ padding, ...style }}>
      <PodLogo width={logo[0]} height={logo[1]} />
      <div className="pod-tip__text">{children}</div>
    </div>
  );
}

/* ---------- Option row (Make a whole → Other options) ---------- */
export function OptionRow({
  to,
  onClick,
  icon,
  title,
  lines,
  amount,
}: {
  to?: string;
  onClick?: () => void;
  icon: ReactNode;
  title: string;
  lines: string[];
  amount: string;
}) {
  const inner = (
    <>
      <div className="option-row__icon">{icon}</div>
      <div className="option-row__body">
        <span className="option-row__title">{title}</span>
        {lines.map((l) => (
          <span key={l} className="sub">
            {l}
          </span>
        ))}
      </div>
      <div className="option-row__amount">
        <span className="option-row__value">{amount}</span>
        <span className="sub" style={{ fontSize: 12 }}>
          saved
        </span>
      </div>
      <ChevronRight />
    </>
  );
  return to ? (
    <Link to={to} className="option-row">
      {inner}
    </Link>
  ) : (
    <button type="button" className="option-row option-row--button" onClick={onClick}>
      {inner}
    </button>
  );
}

/* ---------- Numbered step ---------- */
export function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="step">
      <span className="step__n">{n}</span>
      <span className="step__text">{children}</span>
    </div>
  );
}

/* ---------- Chips ---------- */
export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`chip ${active ? "chip--active" : ""}`} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

/* ---------- Tab bar ---------- */
const TABS = [
  { to: "/shop", label: "Home", Icon: TabHome },
  { to: "/shops", label: "Shops", Icon: TabShops },
  { to: "/brands", label: "Brands", Icon: TabBrands },
  { to: "/savings", label: "Savings", Icon: TabSavings },
  { to: "/orders", label: "Orders", Icon: TabOrders },
] as const;

export function TabBar() {
  return (
    <nav aria-label="Main" className="tabbar">
      {TABS.map(({ to, label, Icon }) => (
        <NavLink key={to} to={to} className={({ isActive }) => `tabbar__item ${isActive ? "is-active" : ""}`}>
          {({ isActive }) => (
            <>
              <Icon strokeWidth={isActive ? 2.1 : 1.7} />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/* ---------- Screen shell ---------- */
/**
 * A screen: scrollable `.scr` content plus an optional overlay layer
 * (tab bar, sticky cart bar, dialogs) that stays put while content scrolls.
 */
export function Screen({
  className,
  style,
  overlay,
  children,
  label,
}: {
  className?: string;
  style?: CSSProperties;
  overlay?: ReactNode;
  children: ReactNode;
  label: string;
}) {
  return (
    <div className="screen">
      <main className={`scr ${className ?? ""}`} style={style} aria-label={label}>
        {children}
      </main>
      {overlay}
    </div>
  );
}
