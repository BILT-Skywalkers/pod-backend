/* Line icons used across the Pod screens, drawn exactly as on the canvas. */
type IconProps = {
  size?: number;
  color?: string;
  strokeWidth?: number;
};

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  "aria-hidden": true as const,
});

export const ChevronLeft = ({ size = 22, color = "#111111", strokeWidth = 2.2 }: IconProps) => (
  <svg
    {...base(size)}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M15 18l-6-6 6-6" />
  </svg>
);

export const ChevronRight = ({ size = 16, color = "#9A9A9A", strokeWidth = 2.4 }: IconProps) => (
  <svg
    {...base(size)}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export const ChevronDown = ({ size = 14, color = "#111111", strokeWidth = 2.4 }: IconProps) => (
  <svg
    {...base(size)}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

export const Search = ({ size = 18, color = "#6B6B6B", strokeWidth = 2.2 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </svg>
);

export const LinkIcon = ({ size = 22, color = "#111111", strokeWidth = 2 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
);

export const Close = ({ size = 20, color = "#111111", strokeWidth = 2.2 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const Lock = ({ size = 11, color = "#6B6B6B", strokeWidth = 2.6 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

export const More = ({ size = 20, color = "#111111" }: IconProps) => (
  <svg {...base(size)} fill={color}>
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

export const Check = ({ size = 18, color = "#14804A", strokeWidth = 2.6 }: IconProps) => (
  <svg
    {...base(size)}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 12l5 5L20 7" />
  </svg>
);

export const Cross = ({ size = 18, color = "#9A9A9A", strokeWidth = 2.4 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const Plus = ({ size = 20, color = "#111111", strokeWidth = 2.2 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const Calendar = ({ size = 20, color = "#111111", strokeWidth = 1.8 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round">
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </svg>
);

export const Building = ({ size = 24, color = "#111111", strokeWidth = 1.8 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round">
    <path d="M5 21V4h10v17M15 9h4v12M3 21h18M8 8h4M8 12h4M8 16h4" />
  </svg>
);

export const BiltHome = ({ size = 20, color = "#FFFFFF", strokeWidth = 2 }: IconProps) => (
  <svg {...base(size)} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round">
    <path d="M4 11l8-6 8 6v9H4z" />
    <path d="M10 20v-5h4v5" />
  </svg>
);

export const Backspace = ({ size = 26, color = "#111111", strokeWidth = 1.8 }: IconProps) => (
  <svg
    {...base(size)}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinejoin="round"
    strokeLinecap="round"
  >
    <path d="M8 5h12v14H8l-5-7z" />
    <path d="M12 9l5 6M17 9l-5 6" />
  </svg>
);

/* Tab bar glyphs (stroke uses currentColor so the tab's color drives them). */
export const TabHome = ({ strokeWidth }: { strokeWidth: number }) => (
  <svg
    {...base(24)}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  </svg>
);

export const TabBrands = ({ strokeWidth }: { strokeWidth: number }) => (
  <svg
    {...base(24)}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8a1 1 0 0 1 0 1.4l-7.6 7.6a1 1 0 0 1-1.4 0z" />
    <circle cx="8" cy="8" r="1.6" />
  </svg>
);

export const TabSavings = ({ strokeWidth }: { strokeWidth: number }) => (
  <svg
    {...base(24)}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="8.5" />
    <path d="M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.6 0-2.8.8-2.8 2s1.2 1.7 2.8 2c1.6.3 2.8.8 2.8 2s-1.2 2-2.8 2c-1.2 0-2.3-.5-2.9-1.3M12 6.5V8M12 16v1.5" />
  </svg>
);

/** Storefront with an awning, for the Shops tab. */
export const TabShops = ({ strokeWidth }: { strokeWidth: number }) => (
  <svg
    {...base(24)}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 9.5 5.5 4h13L20 9.5" />
    <path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" />
    <path d="M5.5 12.5V20h13v-7.5" />
    <path d="M10 20v-4.5h4V20" />
  </svg>
);

export const TabOrders = ({ strokeWidth }: { strokeWidth: number }) => (
  <svg
    {...base(24)}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 7h12l-1 13H7z" />
    <path d="M9 7a3 3 0 0 1 6 0" />
  </svg>
);

/** Small donut used for "Sunday restock" (cart 74% full). */
export const FillRing = ({ percent }: { percent: number }) => (
  <svg width="26" height="26" viewBox="0 0 60 60" aria-hidden="true">
    <g fill="none" strokeWidth="9" transform="rotate(-90 30 30)">
      <circle cx="30" cy="30" r="22" stroke="#D9D9D9" />
      <circle
        cx="30"
        cy="30"
        r="22"
        stroke="#111111"
        pathLength={100}
        strokeDasharray={`${percent} ${100 - percent}`}
      />
    </g>
  </svg>
);

export const Heart = ({ size = 13, filled = false }: { size?: number; filled?: boolean }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth={2}
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 20.5 4.2 12.8a4.9 4.9 0 0 1 0-7 4.9 4.9 0 0 1 7 0l.8.8.8-.8a4.9 4.9 0 0 1 7 0 4.9 4.9 0 0 1 0 7Z" />
  </svg>
);
