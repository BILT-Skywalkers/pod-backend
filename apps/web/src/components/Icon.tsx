/* Line icons used across the Pod screens, drawn exactly as on the canvas. */
import type { ReactNode } from "react";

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

/* Tab bar glyphs. The selected tab fills yellow and keeps its outline. */
const tab = (draw: (fill: string) => ReactNode) =>
  function TabGlyph({ on }: { on: boolean }) {
    return (
      <svg
        {...base(24)}
        fill="none"
        stroke="currentColor"
        strokeWidth={on ? 2.1 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {draw(on ? "#FFD60A" : "none")}
      </svg>
    );
  };
export const TabHome = tab((f) => <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill={f} />);
export const TabShops = tab((f) => (
  <>
    <path d="M5.5 12.5V20h13v-7.5" fill={f} />
    <path d="M5.5 4h13L20 9.5a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0 2.7 2.7 0 0 1-5.3 0z" fill={f} />
    <path d="M10 20v-4.5h4V20" />
  </>
));
export const TabBrands = tab((f) => (
  <>
    <path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8a1 1 0 0 1 0 1.4l-7.6 7.6a1 1 0 0 1-1.4 0z" fill={f} />
    <circle cx="8" cy="8" r="1.6" fill="#FFFFFF" />
  </>
));
export const TabSavings = tab((f) => (
  <>
    <circle cx="12" cy="12" r="8.5" fill={f} />
    <path d="M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.6 0-2.8.8-2.8 2s1.2 1.7 2.8 2c1.6.3 2.8.8 2.8 2s-1.2 2-2.8 2c-1.2 0-2.3-.5-2.9-1.3M12 6.5V8M12 16v1.5" />
  </>
));
export const TabOrders = tab((f) => (
  <>
    <path d="M6 7h12l-1 13H7z" fill={f} />
    <path d="M9 7a3 3 0 0 1 6 0" />
  </>
));

const line = (d: string, size: number, width = 1.9) =>
  function LineIcon() {
    return (
      <svg
        {...base(size)}
        fill="none"
        stroke="currentColor"
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={d} />
      </svg>
    );
  };
export const ChevronDown = line("M6 9l6 6 6-6", 15, 2.4);
export const Mic = line("M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4", 19);
export const Clock = line("M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l2.5 2", 15, 2.2);
export const Tag = line("M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8a1 1 0 0 1 0 1.4l-7.6 7.6a1 1 0 0 1-1.4 0zM8 8h.01", 18, 2);
export const Lock = line("M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3", 12, 2.2);
export const Bag = line("M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0", 20, 2);
export const Phone = line("M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2", 20);
export const Wallet = line("M4 6h16v12H4zM8 10h2v4H8zM13 10h4M13 14h4", 20);
export const Card = line("M3.5 6h17v12h-17zM3.5 10h17M7 14.5h4", 20);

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
