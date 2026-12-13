type PodLogoProps = {
  width: number;
  height: number;
  /** Ring + stem color */
  ink?: string;
  /** Fill of the last (right) ring */
  fill?: string;
  strokeWidth?: number;
  label?: string;
  className?: string;
};

/**
 * The Pod mark: three linked rings with a stem dropping from the first and
 * rising from the last. The last ring is filled.
 */
export function PodLogo({
  width,
  height,
  ink = "#111111",
  fill = "#FFFFFF",
  strokeWidth = 18,
  label = "Pod",
  className,
}: PodLogoProps) {
  return (
    <svg width={width} height={height} viewBox="0 0 224 236" role="img" aria-label={label} className={className}>
      <circle cx="168" cy="118" r="40" fill={fill} />
      <g fill="none" stroke={ink} strokeWidth={strokeWidth} strokeLinecap="round">
        <circle cx="56" cy="118" r="40" />
        <circle cx="112" cy="118" r="40" />
        <circle cx="168" cy="118" r="40" />
        <path d="M16 118V218" />
        <path d="M208 118V18" />
      </g>
    </svg>
  );
}

/** Logo on dark surfaces: white rings, yellow fill. */
export function PodLogoOnDark({ width, height }: { width: number; height: number }) {
  return <PodLogo width={width} height={height} ink="#FFFFFF" fill="#FFD60A" />;
}

/** The o of Pod on its own, with the rings beside it crossing through. Used on the AI shopper button. */
export function PodO({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="62 68 100 100" aria-hidden="true">
      <defs>
        <clipPath id="pod-o-in">
          <circle cx="112" cy="118" r="40" />
        </clipPath>
        <clipPath id="pod-o-out">
          <circle cx="112" cy="118" r="48" />
        </clipPath>
      </defs>
      <circle cx="112" cy="118" r="48" fill="#FFFFFF" />
      <circle cx="168" cy="118" r="40" fill="#FFD60A" clipPath="url(#pod-o-in)" />
      <g fill="none" stroke="#111111" strokeWidth="16" clipPath="url(#pod-o-out)">
        <circle cx="56" cy="118" r="40" />
        <circle cx="168" cy="118" r="40" />
        <circle cx="112" cy="118" r="40" />
      </g>
    </svg>
  );
}

/** The logo draws itself once: a line becomes the o, the rings and stems follow, and the last ring fills. */
export function AnimatedLogo({ width = 200 }: { width?: number }) {
  return (
    <svg width={width} height={Math.round((width * 236) / 224)} viewBox="0 0 224 236" role="img" aria-label="Pod">
      <circle className="logo-in__fill" cx="168" cy="118" r="40" fill="#FFFFFF" />
      <g fill="none" strokeLinecap="round" strokeWidth="16" stroke="#111111">
        <circle className="logo-in__snake" cx="112" cy="118" r="40" pathLength={100} />
        <circle className="logo-in__left" cx="56" cy="118" r="40" pathLength={100} />
        <circle className="logo-in__right" cx="168" cy="118" r="40" pathLength={100} />
        <path className="logo-in__stem" d="M16 118V218" pathLength={100} />
        <path className="logo-in__stem" d="M208 118V18" pathLength={100} />
      </g>
    </svg>
  );
}
