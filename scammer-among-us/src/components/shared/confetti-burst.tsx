const PIECES = [
  { left: "12%", color: "#22c55e", delay: "0ms", rot: "18deg", dx: "-32px" },
  { left: "24%", color: "#22d3ee", delay: "40ms", rot: "-24deg", dx: "-18px" },
  { left: "36%", color: "#facc15", delay: "80ms", rot: "30deg", dx: "-10px" },
  { left: "48%", color: "#a855f7", delay: "20ms", rot: "-16deg", dx: "4px" },
  { left: "58%", color: "#ef4444", delay: "60ms", rot: "22deg", dx: "16px" },
  { left: "70%", color: "#22d3ee", delay: "100ms", rot: "-32deg", dx: "24px" },
  { left: "82%", color: "#facc15", delay: "30ms", rot: "28deg", dx: "30px" },
  { left: "90%", color: "#22c55e", delay: "70ms", rot: "-20deg", dx: "36px" },
];

export function ConfettiBurst() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-30 h-24 overflow-hidden"
      aria-hidden="true"
    >
      {PIECES.map((p, idx) => (
        <span
          key={idx}
          className="animate-confetti-piece absolute top-2 block h-2.5 w-2.5 rounded-sm"
          style={{
            left: p.left,
            backgroundColor: p.color,
            animationDelay: p.delay,
            ["--dx" as string]: p.dx,
            ["--rot" as string]: p.rot,
          }}
        />
      ))}
    </div>
  );
}
