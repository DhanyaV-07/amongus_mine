"use client";

export type SfxName = "click" | "verify" | "correct" | "wrong" | "bribe" | "alert";

const MUTE_KEY = "sau_sfx_muted";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function isSfxMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSfxMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

function tone(
  ctx: AudioContext,
  freq: number,
  duration: number,
  type: OscillatorType,
  gainValue: number,
  delay = 0,
  endFreq?: number
) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Lightweight Web Audio API sound effects (no external audio assets).
 * Automatically respects user mute preference and browser autoplay policies.
 */
export function playSfx(name: SfxName): void {
  if (isSfxMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (name) {
      case "click":
        tone(ctx, 520, 0.055, "triangle", 0.06, 0, 680);
        break;
      case "verify":
        tone(ctx, 420, 0.14, "sine", 0.05, 0, 920);
        tone(ctx, 640, 0.12, "sine", 0.04, 0.08, 1180);
        break;
      case "correct":
        tone(ctx, 523.25, 0.14, "triangle", 0.08, 0);
        tone(ctx, 659.25, 0.14, "triangle", 0.08, 0.09);
        tone(ctx, 783.99, 0.24, "triangle", 0.09, 0.18);
        break;
      case "wrong":
        tone(ctx, 210, 0.18, "sawtooth", 0.06, 0, 140);
        tone(ctx, 165, 0.26, "sawtooth", 0.06, 0.12, 110);
        break;
      case "bribe":
        tone(ctx, 1174.66, 0.12, "sine", 0.07, 0);
        tone(ctx, 1567.98, 0.22, "sine", 0.08, 0.07);
        break;
      case "alert":
        tone(ctx, 880, 0.1, "square", 0.04, 0);
        tone(ctx, 880, 0.1, "square", 0.04, 0.16);
        break;
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}
