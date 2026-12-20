/** Preview-only trim & safe-area guide overlay (stripped during PNG/PDF rasterization). */
export function CardGuides({
  trimWidthMm,
  trimHeightMm,
  bleedMm,
  safeMm = 3,
}: {
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  safeMm?: number;
}) {
  const fullW = trimWidthMm + 2 * bleedMm;
  const fullH = trimHeightMm + 2 * bleedMm;

  return (
    <g data-card-guide="true" pointerEvents="none">
      {/* Subtle tint over bleed margin */}
      <path
        fillRule="evenodd"
        fill="rgba(0, 140, 255, 0.14)"
        d={`M0,0 H${fullW} V${fullH} H0 Z M${bleedMm},${bleedMm} H${bleedMm + trimWidthMm} V${bleedMm + trimHeightMm} H${bleedMm} Z`}
      />
      {/* Trim (cut) line */}
      <rect
        x={bleedMm}
        y={bleedMm}
        width={trimWidthMm}
        height={trimHeightMm}
        fill="none"
        stroke="#00aaff"
        strokeWidth={0.28}
        strokeDasharray="1.5 1"
      />
      {/* Safe area */}
      <rect
        x={bleedMm + safeMm}
        y={bleedMm + safeMm}
        width={Math.max(0, trimWidthMm - 2 * safeMm)}
        height={Math.max(0, trimHeightMm - 2 * safeMm)}
        fill="none"
        stroke="#ff3366"
        strokeWidth={0.18}
        strokeDasharray="1 1.2"
      />
    </g>
  );
}
