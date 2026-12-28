interface CrewmateAvatarProps {
  seed: string;
  size?: number;
  className?: string;
  isLeader?: boolean;
  suitColorOverride?: string;
}

const SUIT_PALETTE = [
  { body: "#ef4444", shade: "#b91c1c" }, // red
  { body: "#22d3ee", shade: "#0891b2" }, // cyan
  { body: "#22c55e", shade: "#15803d" }, // lime/green
  { body: "#a855f7", shade: "#7e22ce" }, // purple
  { body: "#f59e0b", shade: "#b45309" }, // amber/orange
  { body: "#ec4899", shade: "#be185d" }, // pink
  { body: "#3b82f6", shade: "#1d4ed8" }, // blue
  { body: "#facc15", shade: "#ca8a04" }, // yellow
  { body: "#14b8a6", shade: "#0f766e" }, // teal
  { body: "#f97316", shade: "#c2410c" }, // coral
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Pure SVG cartoon crewmate avatar — deterministic suit color from anonymous ID.
 * Zero external assets and does not reveal hidden game roles.
 */
export function CrewmateAvatar({
  seed,
  size = 40,
  className,
  isLeader = false,
  suitColorOverride,
}: CrewmateAvatarProps) {
  const picked = SUIT_PALETTE[hashSeed(seed) % SUIT_PALETTE.length];
  const body = suitColorOverride ?? picked.body;
  const shade = suitColorOverride ? "#0f172a" : picked.shade;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Backpack */}
      <rect
        x="10"
        y="25"
        width="12"
        height="22"
        rx="5"
        fill={shade}
        stroke="#020617"
        strokeWidth="3.2"
      />
      {/* Main Body */}
      <path
        d="M20 24C20 15.1634 26.268 10 34 10C41.732 10 48 15.1634 48 24V49C48 52.3137 45.3137 55 42 55H39C37.3431 55 36 53.6569 36 52V47H32V52C32 53.6569 30.6569 55 29 55H26C22.6863 55 20 52.3137 20 49V24Z"
        fill={body}
        stroke="#020617"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      {/* Subtle lower shading */}
      <path
        d="M22.5 41.5C26 45 41 45 45.5 41.5V48.5C45.5 51 43.5 52.5 41 52.5H38.5V45H29.5V52.5H27C24.5 52.5 22.5 51 22.5 48.5V41.5Z"
        fill={shade}
        opacity="0.45"
      />
      {/* Glossy visor */}
      <rect
        x="29"
        y="19"
        width="23"
        height="13.5"
        rx="6.75"
        fill="#7dd3fc"
        stroke="#020617"
        strokeWidth="3.2"
      />
      {/* Visor shadow */}
      <path
        d="M32 27.5C35.5 30 45.5 30 49 27.5"
        stroke="#0284c7"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Visor shine */}
      <rect x="34" y="21.5" width="9" height="3.2" rx="1.6" fill="#e0f2fe" />
      {/* Top suit highlight */}
      <path
        d="M27 15.5C29.5 13.5 32.5 13 35.5 13"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.45"
      />
      {/* Optional gold leader crown */}
      {isLeader && (
        <path
          d="M24 11L27 3L34 8L41 3L44 11Z"
          fill="#facc15"
          stroke="#020617"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
