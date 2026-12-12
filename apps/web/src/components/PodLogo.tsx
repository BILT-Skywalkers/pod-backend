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
