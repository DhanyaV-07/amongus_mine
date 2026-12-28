"use client";

import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { isSfxMuted, playSfx, setSfxMuted } from "@/lib/audio/sfx";

export function SoundToggle() {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setMuted(isSfxMuted());
  }, []);

  function handleToggle() {
    const next = !muted;
    setMuted(next);
    setSfxMuted(next);
    if (!next) {
      playSfx("click");
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
      title={muted ? "Sound Effects Off" : "Sound Effects On"}
      className="btn-arcade inline-flex items-center gap-1.5 rounded-xl border-2 border-border-subtle bg-hull px-3 py-1.5 font-mono text-[11px] font-semibold text-ink-secondary hover:border-cyan-accent/60 hover:text-cyan-accent"
    >
      {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-cyan-accent" />}
      <span className="hidden sm:inline">{muted ? "SFX OFF" : "SFX ON"}</span>
    </button>
  );
}
