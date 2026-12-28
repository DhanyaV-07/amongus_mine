"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  FastForward,
  Flag,
  ListChecks,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import type { GameReadinessReport, GameSettingsDetail } from "@/lib/services/host-settings-service";
import type { GameStatus } from "@/types/game";
import { cn } from "@/lib/utils/cn";

interface OverviewControlsTabProps {
  settings: GameSettingsDetail;
  readiness: GameReadinessReport;
  busyAction: string | null;
  onStart: () => Promise<void>;
  onPause: () => Promise<void>;
  onResume: () => Promise<void>;
  onEndEarly: (reason: string) => Promise<void>;
  onDispatchTasks: (input: { roundNumber?: number; tasksPerPlayer?: number }) => Promise<void>;
  onSweep: () => Promise<void>;
  onAdvanceRound: (opts?: { enterFinalRound?: boolean; finalizeGame?: boolean }) => Promise<boolean>;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: "players" | "settings" | "evidence" | "tasks" | "logs" | "debrief") => void;
}

const STATUS_BADGE: Record<GameStatus, string> = {
  lobby: "border-amber-warn/40 bg-amber-warn/10 text-amber-warn",
  active: "border-green-verified/40 bg-green-verified/10 text-green-verified",
  paused: "border-cyan-accent/40 bg-cyan-accent/10 text-cyan-accent",
  final_round: "border-purple-accent/40 bg-purple-accent/10 text-purple-accent",
  ended: "border-border-subtle bg-hull text-ink-secondary",
  ended_early: "border-red-alert/40 bg-red-alert/10 text-red-alert",
};

function formatClock(totalSeconds: number | null): string {
  if (totalSeconds === null || Number.isNaN(totalSeconds)) return "—";
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function remainingFromIso(targetIso: string | null, nowMs: number | null): number | null {
  if (!targetIso || nowMs === null) return null;
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

export function OverviewControlsTab({
  settings,
  readiness,
  busyAction,
  onStart,
  onPause,
  onResume,
  onEndEarly,
  onDispatchTasks,
  onSweep,
  onAdvanceRound,
  onRefresh,
  onNavigateTab,
}: OverviewControlsTabProps) {
  const isLive = settings.status === "active" || settings.status === "final_round";
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [endReason, setEndReason] = useState("");
  const [endError, setEndError] = useState<string | null>(null);
  const [dispatchRound, setDispatchRound] = useState("");
  const [tasksPerPlayer, setTasksPerPlayer] = useState("");

  useEffect(() => {
    if (!isLive) return;
    const raf = window.requestAnimationFrame(() => setNowMs(Date.now()));
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearInterval(interval);
    };
  }, [isLive]);

  const masterDisplay =
    settings.status === "paused"
      ? formatClock(settings.remainingGameSeconds)
      : settings.status === "lobby"
        ? formatClock(settings.totalDurationSeconds)
        : settings.status === "ended" || settings.status === "ended_early"
          ? "00:00"
          : formatClock(remainingFromIso(settings.masterEndsAt, nowMs));

  const roundTargetIso =
    settings.status === "final_round" && settings.finalRoundEndsAt
      ? settings.finalRoundEndsAt
      : settings.roundEndsAt;

  const roundDisplay =
    settings.status === "paused"
      ? formatClock(settings.remainingRoundSeconds)
      : settings.status === "lobby"
        ? formatClock(settings.roundDurationSeconds)
        : settings.status === "ended" || settings.status === "ended_early"
          ? "00:00"
          : formatClock(remainingFromIso(roundTargetIso, nowMs));

  async function submitEndEarly() {
    setEndError(null);
    const trimmed = endReason.trim();
    if (trimmed.length < 3) {
      setEndError("Enter a brief reason (at least 3 characters) before ending early.");
      return;
    }
    await onEndEarly(trimmed);
    setShowEndConfirm(false);
    setEndReason("");
  }

  async function handleDispatchClick() {
    const payload: { roundNumber?: number; tasksPerPlayer?: number } = {};
    if (dispatchRound.trim() !== "") payload.roundNumber = Number(dispatchRound);
    if (tasksPerPlayer.trim() !== "") payload.tasksPerPlayer = Number(tasksPerPlayer);
    await onDispatchTasks(payload);
  }

  const blockerChecks = readiness.checks.filter((c) => c.severity === "blocker");
  const warningChecks = readiness.checks.filter((c) => c.severity === "warning");
  const passedBlockers = blockerChecks.filter((c) => c.passed).length;

  return (
    <div className="space-y-6">
      <section className="panel-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold text-ink-primary">{settings.gameName}</h2>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider",
                  STATUS_BADGE[settings.status]
                )}
              >
                {settings.status.replaceAll("_", " ")}
              </span>
            </div>
            <p className="font-mono text-xs text-ink-muted">
              Game ID: <span className="text-ink-secondary">{settings.gameId}</span> · Round{" "}
              <span className="text-cyan-accent">{settings.currentRound}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/board"
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-accent/40 bg-cyan-accent/10 px-3.5 py-2 text-xs font-semibold text-cyan-accent hover:bg-cyan-accent/20"
            >
              <Radio className="h-3.5 w-3.5" />
              Public Board
            </Link>
            <button
              type="button"
              onClick={onRefresh}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-hull px-3.5 py-2 text-xs font-medium text-ink-secondary hover:border-cyan-accent/40 hover:text-cyan-accent disabled:opacity-60"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", busyAction === "refresh" && "animate-spin")} />
              Sync Live State
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-cyan-accent" />
              Master Timer
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-cyan-accent">{masterDisplay}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {settings.status === "paused" ? "Frozen at pause" : "Server-authoritative"}
            </p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-purple-accent" />
              {settings.status === "final_round" ? "Final Countdown" : "Round Timer"}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-purple-accent">{roundDisplay}</p>
            <p className="mt-1 text-xs text-ink-muted">Round {settings.currentRound || 1} clock</p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <Users className="h-3.5 w-3.5 text-green-verified" />
              Active Roster
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-ink-primary">
              {readiness.playerCount}
            </p>
            <p className="mt-1 font-mono text-[11px] text-ink-muted">
              {readiness.roleCounts.crew_member}C · {readiness.roleCounts.scammer}I ·{" "}
              {readiness.roleCounts.security_manager}S
            </p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <Database className="h-3.5 w-3.5 text-amber-warn" />
              Content Bank
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-ink-primary">
              {readiness.activeTaskCount}{" "}
              <span className="text-sm font-normal text-ink-muted">tasks</span>
            </p>
            <p className="mt-1 text-xs text-ink-muted">{readiness.evidenceCount} evidence records</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border-subtle pt-5">
          {settings.status === "lobby" && (
            <button
              type="button"
              onClick={onStart}
              disabled={!readiness.canStart || busyAction !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-green-verified px-5 py-2.5 text-sm font-semibold text-void hover:bg-green-verified/90 disabled:opacity-45"
            >
              {busyAction === "start" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Start Simulation (Round 1)
            </button>
          )}

          {isLive && (
            <button
              type="button"
              onClick={onPause}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-accent/45 bg-cyan-accent/15 px-4 py-2.5 text-sm font-semibold text-cyan-accent hover:bg-cyan-accent/25 disabled:opacity-50"
            >
              {busyAction === "pause" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />}
              Pause All Timers
            </button>
          )}

          {settings.status === "paused" && (
            <button
              type="button"
              onClick={onResume}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-green-verified px-4 py-2.5 text-sm font-semibold text-void hover:bg-green-verified/90 disabled:opacity-50"
            >
              {busyAction === "resume" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Resume Simulation
            </button>
          )}

          {isLive && (
            <>
              <button
                type="button"
                onClick={() => void onSweep()}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-xs font-semibold text-ink-primary hover:border-amber-warn/45 hover:text-amber-warn disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Sweep Overdue
              </button>
              <button
                type="button"
                onClick={() => void onAdvanceRound()}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-accent/45 bg-purple-accent/15 px-3.5 py-2.5 text-xs font-semibold text-purple-accent hover:bg-purple-accent/25 disabled:opacity-50"
              >
                <FastForward className="h-3.5 w-3.5" />
                Advance Round
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextRound = (settings.currentRound || 1) + 1;
                  void (async () => {
                    const advanced = await onAdvanceRound();
                    if (advanced) {
                      await onDispatchTasks({ roundNumber: nextRound });
                    }
                  })();
                }}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-accent px-3.5 py-2.5 text-xs font-semibold text-ink-primary hover:bg-purple-accent/90 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Advance &amp; Dispatch R{(settings.currentRound || 1) + 1}
              </button>
              {settings.status === "active" && (
                <button
                  type="button"
                  onClick={() => void onAdvanceRound({ enterFinalRound: true })}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-warn/45 bg-amber-warn/15 px-3.5 py-2.5 text-xs font-semibold text-amber-warn hover:bg-amber-warn/25 disabled:opacity-50"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Final Round
                </button>
              )}
              <button
                type="button"
                onClick={() => void onAdvanceRound({ finalizeGame: true })}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary disabled:opacity-50"
              >
                Finalize &amp; Debrief
              </button>
            </>
          )}

          {(isLive || settings.status === "paused") && (
            <button
              type="button"
              onClick={() => {
                setShowEndConfirm((prev) => !prev);
                setEndError(null);
              }}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-xl border border-red-alert/45 bg-red-alert/10 px-4 py-2.5 text-sm font-semibold text-red-alert hover:bg-red-alert/20 disabled:opacity-50"
            >
              <Square className="h-4 w-4" />
              End Game Early
            </button>
          )}

          {(settings.status === "ended" || settings.status === "ended_early") && (
            <button
              type="button"
              onClick={() => onNavigateTab("debrief")}
              className="rounded-xl bg-amber-warn px-4 py-2.5 text-xs font-semibold text-void hover:bg-amber-warn/90"
            >
              Open Final Debrief
            </button>
          )}
        </div>

        {isLive && (
          <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-purple-accent/35 bg-purple-accent/10 p-4">
            <div className="mr-auto min-w-[200px] space-y-0.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-purple-accent">
                Mission Dispatch
              </p>
              <p className="text-xs text-ink-secondary">
                Idempotent round dispatch to active players using role weights.
              </p>
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-ink-muted">Round</label>
              <input
                type="number"
                min={1}
                max={20}
                value={dispatchRound}
                onChange={(e) => setDispatchRound(e.target.value)}
                placeholder={String(settings.currentRound || 1)}
                className="w-20 rounded-lg border border-border-subtle bg-hull px-2.5 py-2 font-mono text-xs text-ink-primary"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-ink-muted">Per Player</label>
              <input
                type="number"
                min={1}
                max={12}
                value={tasksPerPlayer}
                onChange={(e) => setTasksPerPlayer(e.target.value)}
                placeholder="All"
                className="w-20 rounded-lg border border-border-subtle bg-hull px-2.5 py-2 font-mono text-xs text-ink-primary"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleDispatchClick()}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-accent px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-purple-accent/90 disabled:opacity-50"
            >
              {busyAction === "assign" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Dispatch Round Tasks
            </button>
          </div>
        )}

        {showEndConfirm && (
          <div className="mt-4 space-y-3 rounded-xl border border-red-alert/45 bg-red-alert/10 p-4">
            <p className="text-sm font-semibold text-red-alert">Confirm Early Game Termination</p>
            <input
              type="text"
              value={endReason}
              onChange={(e) => setEndReason(e.target.value)}
              placeholder="Reason (at least 3 characters)"
              className="w-full rounded-lg border border-border-subtle bg-hull px-3 py-2 text-sm text-ink-primary"
            />
            {endError && <p className="text-xs text-red-alert">{endError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={submitEndEarly}
                disabled={busyAction !== null}
                className="rounded-lg bg-red-alert px-4 py-2 text-xs font-semibold text-void"
              >
                Confirm End Early
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowEndConfirm(false);
                  setEndReason("");
                  setEndError(null);
                }}
                className="rounded-lg border border-border-subtle bg-hull px-4 py-2 text-xs text-ink-secondary"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="panel-card p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-cyan-accent" />
            <h2 className="text-base font-semibold text-ink-primary">Launch Readiness Checklist</h2>
          </div>
          <span
            className={cn(
              "rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase",
              readiness.canStart
                ? "border-green-verified/35 bg-green-verified/10 text-green-verified"
                : "border-amber-warn/35 bg-amber-warn/10 text-amber-warn"
            )}
          >
            {passedBlockers}/{blockerChecks.length} Blockers Passed
          </span>
        </div>

        <div className="space-y-2.5">
          {[...blockerChecks, ...warningChecks].map((item) => (
            <div
              key={item.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3",
                item.passed
                  ? "border-green-verified/25 bg-green-verified/5"
                  : item.severity === "blocker"
                    ? "border-red-alert/35 bg-red-alert/5"
                    : "border-amber-warn/30 bg-amber-warn/5"
              )}
            >
              <div className="flex items-start gap-2.5">
                {item.passed ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-verified" />
                ) : item.severity === "blocker" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-alert" />
                ) : (
                  <Shield className="mt-0.5 h-4 w-4 shrink-0 text-amber-warn" />
                )}
                <div>
                  <p className="text-sm font-medium text-ink-primary">{item.label}</p>
                  <p className="text-xs text-ink-secondary">{item.detail}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}