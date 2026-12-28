"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coins,
  Database,
  FileSearch,
  History,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  SecurityConsolePayload,
  VerdictResult,
} from "@/lib/services/security-service";
import type { GameStatus } from "@/types/game";
import { SecurityBribesPanel } from "@/components/security/security-bribes-panel";
import { CrewmateAvatar } from "@/components/shared/crewmate-avatar";
import { SoundToggle } from "@/components/shared/sound-toggle";
import { playSfx } from "@/lib/audio/sfx";
import { cn } from "@/lib/utils/cn";

type SecurityTab = "queue" | "active" | "bribes" | "history";

interface SecurityConsoleClientProps {
  initialData: SecurityConsolePayload;
}

const STATUS_BADGE: Record<GameStatus, string> = {
  lobby: "border-amber-warn/40 bg-amber-warn/10 text-amber-warn",
  active: "border-green-verified/40 bg-green-verified/10 text-green-verified",
  paused: "border-cyan-accent/40 bg-cyan-accent/10 text-cyan-accent",
  final_round: "border-purple-accent/40 bg-purple-accent/10 text-purple-accent",
  ended: "border-border-subtle bg-hull text-ink-secondary",
  ended_early: "border-red-alert/40 bg-red-alert/10 text-red-alert",
};

const SCOPE_BADGE: Record<string, string> = {
  task_linked: "border-cyan-accent/35 bg-cyan-accent/10 text-cyan-accent",
  game_wide: "border-green-verified/35 bg-green-verified/10 text-green-verified",
  investigation_only: "border-purple-accent/40 bg-purple-accent/15 text-purple-accent",
};

function formatClock(totalSeconds: number | null): string {
  if (totalSeconds === null || Number.isNaN(totalSeconds)) return "—";
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function secondsLeft(targetIso: string | null, nowMs: number | null): number | null {
  if (!targetIso || nowMs === null) return null;
  const ms = Date.parse(targetIso);
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.ceil((ms - nowMs) / 1000));
}

function formatSigned(val: number): string {
  return val > 0 ? `+${val.toLocaleString()}` : val.toLocaleString();
}

export function SecurityConsoleClient({ initialData }: SecurityConsoleClientProps) {
  const [data, setData] = useState<SecurityConsolePayload>(initialData);
  const [activeTab, setActiveTab] = useState<SecurityTab>(
    initialData.activeInvestigation ? "active" : "queue"
  );
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const [selectedEvRefs, setSelectedEvRefs] = useState<string[]>([]);
  const [openedEvId, setOpenedEvId] = useState<string | null>(null);
  const [decision, setDecision] = useState<"substantiated" | "dismissed">("dismissed");
  const [decisionReason, setDecisionReason] = useState("");
  const [confirmVerdict, setConfirmVerdict] = useState(false);
  const [deciding, setDeciding] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [verdictReceipt, setVerdictReceipt] = useState<VerdictResult | null>(null);
  const prevBribesRef = useRef(initialData.pendingBribesCount);

  useEffect(() => {
    if (data.pendingBribesCount > prevBribesRef.current) {
      playSfx("bribe");
    }
    prevBribesRef.current = data.pendingBribesCount;
  }, [data.pendingBribesCount]);

  const { game, officer, activeInvestigation, openQueue, claimedQueue, history } = data;
  const isLive = game.status === "active" || game.status === "final_round";
  const isEnded = game.status === "ended" || game.status === "ended_early";

  const syncQueue = useCallback(async (silent = false) => {
    if (!silent) setSyncing(true);
    try {
      const res = await fetch("/api/security/queue");
      const json = (await res.json()) as SecurityConsolePayload & { error?: string };
      if (!res.ok || !json.game) {
        if (!silent) setError(json.error ?? "Failed to sync Security queue.");
        return;
      }
      setData(json);
    } catch {
      if (!silent) setError("Network error while syncing Security Console.");
    } finally {
      if (!silent) setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!isLive) return;
    const raf = window.requestAnimationFrame(() => setNowMs(Date.now()));
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearInterval(interval);
    };
  }, [isLive]);

  useEffect(() => {
    if (isEnded) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible" && !deciding && !claimingId) {
        void syncQueue(true);
      }
    }, 12000);
    return () => window.clearInterval(interval);
  }, [isEnded, deciding, claimingId, syncQueue]);

  async function handleClaim(reportId: string) {
    setError(null);
    setVerdictReceipt(null);
    setClaimingId(reportId);
    try {
      const res = await fetch(`/api/security/reports/${reportId}/claim`, {
        method: "POST",
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Could not claim this case.");
        await syncQueue(true);
        return;
      }
      setSelectedEvRefs([]);
      setOpenedEvId(null);
      setDecision("dismissed");
      setDecisionReason("");
      setConfirmVerdict(false);
      await syncQueue(true);
      setActiveTab("active");
    } catch {
      setError("Network error while claiming case.");
    } finally {
      setClaimingId(null);
    }
  }

  function toggleEvidenceRef(refCode: string) {
    setSelectedEvRefs((prev) =>
      prev.includes(refCode) ? prev.filter((r) => r !== refCode) : [...prev, refCode]
    );
  }

  async function handleSubmitVerdict() {
    if (!activeInvestigation) return;
    setError(null);
    setDeciding(true);
    try {
      const res = await fetch(
        `/api/security/investigations/${activeInvestigation.investigationId}/decide`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            decisionReason: decisionReason.trim(),
            evidenceRefs: selectedEvRefs,
          }),
        }
      );
      const json = (await res.json()) as { result?: VerdictResult; error?: string };
      if (!res.ok || !json.result) {
        setError(json.error ?? "Failed to submit verdict.");
        setConfirmVerdict(false);
        await syncQueue(true);
        return;
      }
      setVerdictReceipt(json.result);
      setSelectedEvRefs([]);
      setOpenedEvId(null);
      setDecisionReason("");
      setConfirmVerdict(false);
      await syncQueue(true);
      setActiveTab("queue");
    } catch {
      setError("Network error while submitting verdict.");
    } finally {
      setDeciding(false);
    }
  }

  const invSeconds = activeInvestigation
    ? game.status === "paused"
      ? activeInvestigation.remainingSecondsAtPause
      : secondsLeft(activeInvestigation.deadlineAt, nowMs)
    : null;
  const masterSeconds =
    game.status === "paused"
      ? game.remainingGameSeconds
      : isEnded
        ? 0
        : secondsLeft(game.masterEndsAt, nowMs);

  const canClaimGlobally = isLive && officer.status === "active" && !activeInvestigation;

  return (
    <div className="space-y-6">
      {/* Status & KPI Strip */}
      <section className="panel-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <CrewmateAvatar seed={officer.anonymousPlayerId} size={36} className="shrink-0" />
            <span className="font-mono text-sm font-bold text-ink-primary">{game.name}</span>
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider",
                STATUS_BADGE[game.status]
              )}
            >
              {game.status.replaceAll("_", " ")}
            </span>
            <span className="font-mono text-xs text-ink-muted">
              Round <span className="text-cyan-accent">{game.currentRound || "—"}</span> · Case Window{" "}
              <span className="text-purple-accent">{game.investigationDurationSeconds}s</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 font-mono text-xs text-ink-secondary">
              <Clock className="h-3.5 w-3.5 text-cyan-accent" />
              Game: <strong className="text-cyan-accent">{formatClock(masterSeconds)}</strong>
            </span>
            <SoundToggle />
            <button
              type="button"
              onClick={() => {
                playSfx("click");
                void syncQueue(false);
              }}
              disabled={syncing}
              className="btn-arcade inline-flex items-center gap-1.5 rounded-xl border-2 border-border-subtle bg-hull px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:border-cyan-accent/50 hover:text-cyan-accent disabled:opacity-60"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
              Sync Queue
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <Coins className="h-3.5 w-3.5 text-green-verified" />
              Officer Balance
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-green-verified">
              {officer.currentBalance.toLocaleString()}
            </p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-purple-accent" />
              Clearance Status
            </p>
            <p className="mt-1 font-mono text-lg font-bold uppercase text-purple-accent">
              {officer.status}
            </p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <FileSearch className="h-3.5 w-3.5 text-amber-warn" />
              Open Queue
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-warn">{openQueue.length}</p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-cyan-accent" />
              Active Case Timer
            </p>
            <p
              className={cn(
                "mt-1 font-mono text-2xl font-bold",
                activeInvestigation
                  ? invSeconds !== null && invSeconds <= 30
                    ? "text-red-alert"
                    : "text-cyan-accent"
                  : "text-ink-muted"
              )}
            >
              {activeInvestigation
                ? game.status === "paused"
                  ? `PAUSED ${formatClock(invSeconds)}`
                  : formatClock(invSeconds)
                : "IDLE"}
            </p>
          </div>
        </div>
      </section>

      {game.status === "paused" && (
        <div className="flex items-center gap-2 rounded-xl border border-cyan-accent/40 bg-cyan-accent/10 px-4 py-3 text-xs text-cyan-accent">
          <Lock className="h-4 w-4 shrink-0" />
          Simulation paused — investigation clocks are frozen and claims/verdicts are paused.
        </div>
      )}

      {officer.status !== "active" && (
        <div className="flex items-center gap-2 rounded-xl border border-red-alert/40 bg-red-alert/10 px-4 py-3 text-xs text-red-alert">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Your account is currently {officer.status}. You cannot claim or decide cases.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-alert/40 bg-red-alert/10 px-4 py-3 text-sm text-red-alert"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {verdictReceipt && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-green-verified/40 bg-green-verified/10 px-4 py-3.5 text-sm text-green-verified"
        >
          <div className="space-y-1">
            <p className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              {verdictReceipt.caseCode} finalized: {verdictReceipt.outcomeLabel}
            </p>
            <p className="font-mono text-xs text-ink-primary">
              Decision: {verdictReceipt.decision.toUpperCase()} · Officer Delta:{" "}
              {formatSigned(verdictReceipt.officerScoreDelta)} · New Balance:{" "}
              {verdictReceipt.newOfficerBalance.toLocaleString()}
            </p>
          </div>
          <button type="button" onClick={() => setVerdictReceipt(null)} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border-subtle bg-panel p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab("queue")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold",
            activeTab === "queue"
              ? "border-purple-accent/45 bg-purple-accent/15 text-purple-accent"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <FileSearch className="h-3.5 w-3.5" />
          Case Queue ({openQueue.length} Open · {claimedQueue.length} Claimed)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("active")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold",
            activeTab === "active"
              ? "border-cyan-accent/45 bg-cyan-accent/15 text-cyan-accent"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <Clock className="h-3.5 w-3.5" />
          Active Investigation {activeInvestigation ? `(${activeInvestigation.caseCode})` : ""}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("bribes")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold",
            activeTab === "bribes"
              ? "border-amber-warn/45 bg-amber-warn/15 text-amber-warn"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <Coins className="h-3.5 w-3.5" />
          Bribe Offers
          {data.pendingBribesCount > 0 && (
            <span className="animate-wiggle rounded-full bg-amber-warn px-1.5 py-0.5 font-mono text-[10px] font-bold text-void shadow-[0_2px_0_#020617]">
              {data.pendingBribesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold",
            activeTab === "history"
              ? "border-purple-accent/45 bg-purple-accent/15 text-purple-accent"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <History className="h-3.5 w-3.5" />
          Case History ({history.length})
        </button>
      </nav>

      {/* Queue Tab */}
      {activeTab === "queue" && (
        <div className="space-y-4">
          {openQueue.length === 0 && claimedQueue.length === 0 ? (
            <div className="panel-card px-6 py-10 text-center text-sm text-ink-muted">
              No pending or active reports right now. New player reports appear here automatically.
            </div>
          ) : (
            <div className="space-y-3">
              {[...openQueue, ...claimedQueue].map((item) => (
                <article key={item.id} className="panel-card p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-cyan-accent">
                          {item.caseCode}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase",
                            item.status === "open"
                              ? "border-amber-warn/35 bg-amber-warn/10 text-amber-warn"
                              : "border-purple-accent/35 bg-purple-accent/10 text-purple-accent"
                          )}
                        >
                          {item.status}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          {item.reasonCategory.replaceAll("_", " ")}
                        </span>
                      </div>
                      <p className="text-xs text-ink-secondary">
                        Reporter:{" "}
                        <span className="font-mono text-ink-primary">
                          {item.reporterAnonymousId}
                        </span>{" "}
                        → Suspect:{" "}
                        <span className="font-mono font-semibold text-red-alert">
                          {item.reportedAnonymousId}
                        </span>
                      </p>
                      {item.relatedTaskTitle && (
                        <p className="text-xs text-ink-muted">
                          Related Mission:{" "}
                          <span className="text-ink-secondary">{item.relatedTaskTitle}</span>
                        </p>
                      )}
                    </div>

                    <div className="shrink-0">
                      {item.status === "open" ? (
                        item.conflictOfInterest ? (
                          <span className="rounded-lg border border-border-subtle bg-hull px-3 py-1.5 font-mono text-[11px] text-ink-muted">
                            Conflict of Interest
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canClaimGlobally || claimingId !== null}
                            onClick={() => void handleClaim(item.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-accent px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-purple-accent/90 disabled:opacity-45"
                          >
                            {claimingId === item.id && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            Claim Case
                          </button>
                        )
                      ) : item.claimedByMe ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab("active")}
                          className="rounded-xl border border-cyan-accent/45 bg-cyan-accent/15 px-3.5 py-2 text-xs font-semibold text-cyan-accent hover:bg-cyan-accent/25"
                        >
                          Open Workspace
                        </button>
                      ) : (
                        <span className="rounded-lg border border-border-subtle bg-hull px-3 py-1.5 font-mono text-[11px] text-ink-muted">
                          Claimed by Another Officer
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-xs leading-relaxed text-ink-primary">
                    {item.reason}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active Investigation Tab */}
      {activeTab === "active" && (
        <>
          {!activeInvestigation ? (
            <div className="panel-card px-6 py-10 text-center text-sm text-ink-muted">
              No active investigation assigned. Claim an open report from the Case Queue to start
              your {game.investigationDurationSeconds}-second review window.
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-5">
              {/* Left Column: Case Details + Telemetry + Verdict Form */}
              <div className="space-y-6 xl:col-span-2">
                <section className="panel-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-purple-accent">
                        Active Case
                      </p>
                      <h2 className="font-mono text-lg font-bold text-cyan-accent">
                        {activeInvestigation.caseCode}
                      </h2>
                    </div>
                    <span
                      className={cn(
                        "rounded-xl border px-3 py-1.5 font-mono text-sm font-bold",
                        invSeconds !== null && invSeconds <= 30
                          ? "border-red-alert/45 bg-red-alert/10 text-red-alert"
                          : "border-cyan-accent/40 bg-cyan-accent/10 text-cyan-accent"
                      )}
                    >
                      {game.status === "paused"
                        ? `PAUSED ${formatClock(invSeconds)}`
                        : formatClock(invSeconds)}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <p className="text-ink-secondary">
                      Reporter:{" "}
                      <span className="font-mono text-ink-primary">
                        {activeInvestigation.report.reporterAnonymousId}
                      </span>
                    </p>
                    <p className="text-ink-secondary">
                      Suspect:{" "}
                      <span className="font-mono font-bold text-red-alert">
                        {activeInvestigation.report.reportedAnonymousId}
                      </span>{" "}
                      ({activeInvestigation.report.reportedStatus}, balance{" "}
                      <span className="font-mono text-green-verified">
                        {activeInvestigation.report.reportedBalance.toLocaleString()}
                      </span>
                      )
                    </p>
                    <p className="text-ink-secondary">
                      Category:{" "}
                      <span className="font-mono text-ink-primary">
                        {activeInvestigation.report.reasonCategory.replaceAll("_", " ")}
                      </span>
                    </p>
                  </div>

                  <p className="rounded-xl border border-border-subtle bg-hull p-3 text-xs leading-relaxed text-ink-primary">
                    {activeInvestigation.report.reason}
                  </p>

                  {activeInvestigation.report.relatedTask && (
                    <div className="rounded-xl border border-border-subtle bg-hull p-3 space-y-1 text-xs">
                      <p className="font-mono text-[10px] uppercase text-cyan-accent">
                        Linked Mission (Round {activeInvestigation.report.relatedTask.roundNumber})
                      </p>
                      <p className="font-semibold text-ink-primary">
                        {activeInvestigation.report.relatedTask.title}
                      </p>
                      <p className="text-ink-secondary">
                        Sender: {activeInvestigation.report.relatedTask.senderDisplay}
                      </p>
                      <p className="text-ink-muted">
                        {activeInvestigation.report.relatedTask.description}
                      </p>
                    </div>
                  )}
                </section>

                {/* Suspect Telemetry (no role or answer-key leaks) */}
                <section className="panel-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-ink-primary">
                    Suspect Activity Summary
                  </h3>
                  <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                    <div className="rounded-lg border border-border-subtle bg-hull p-2.5">
                      <span className="text-ink-muted">Submitted</span>
                      <p className="text-base font-bold text-ink-primary">
                        {activeInvestigation.suspectTelemetry.submittedCount}/
                        {activeInvestigation.suspectTelemetry.totalAssigned}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border-subtle bg-hull p-2.5">
                      <span className="text-ink-muted">Evidence Views</span>
                      <p className="text-base font-bold text-cyan-accent">
                        {activeInvestigation.suspectTelemetry.evidenceViewedCount}
                      </p>
                    </div>
                  </div>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto">
                    {activeInvestigation.suspectTelemetry.recentTasks.map((t) => (
                      <div
                        key={`${t.taskId}-${t.submittedAt ?? "open"}`}
                        className="rounded-lg border border-border-subtle/70 bg-hull px-3 py-2 text-[11px]"
                      >
                        <p className="font-medium text-ink-primary">
                          R{t.roundNumber}: {t.taskTitle}
                        </p>
                        <p className="font-mono text-ink-muted">
                          {t.status} · action: {t.submittedAction ?? "—"} · verify logs:{" "}
                          {t.verifiedEvidenceCount}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Verdict Form */}
                <section className="panel-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-ink-primary">Submit Verdict</h3>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDecision("dismissed");
                        setConfirmVerdict(false);
                      }}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-xs font-semibold",
                        decision === "dismissed"
                          ? "border-cyan-accent/50 bg-cyan-accent/15 text-cyan-accent"
                          : "border-border-subtle bg-hull text-ink-secondary"
                      )}
                    >
                      Dismiss Case
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDecision("substantiated");
                        setConfirmVerdict(false);
                      }}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-xs font-semibold",
                        decision === "substantiated"
                          ? "border-red-alert/50 bg-red-alert/15 text-red-alert"
                          : "border-border-subtle bg-hull text-ink-secondary"
                      )}
                    >
                      Substantiate
                    </button>
                  </div>

                  <p className="font-mono text-[11px] text-ink-muted">
                    Attached Evidence Refs:{" "}
                    <span className="text-cyan-accent">
                      {selectedEvRefs.length > 0 ? selectedEvRefs.join(", ") : "None selected"}
                    </span>
                  </p>

                  <textarea
                    rows={3}
                    value={decisionReason}
                    onChange={(e) => {
                      setDecisionReason(e.target.value);
                      setConfirmVerdict(false);
                    }}
                    placeholder="Document your evidence-based verdict rationale (min 10 chars)..."
                    className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted"
                  />

                  {!confirmVerdict ? (
                    <button
                      type="button"
                      disabled={!isLive || officer.status !== "active" || deciding}
                      onClick={() => {
                        setError(null);
                        if (decisionReason.trim().length < 10) {
                          setError("Provide a rationale of at least 10 characters before submitting.");
                          return;
                        }
                        setConfirmVerdict(true);
                      }}
                      className="w-full rounded-xl bg-purple-accent px-4 py-2.5 text-xs font-semibold text-ink-primary hover:bg-purple-accent/90 disabled:opacity-45"
                    >
                      Review &amp; Finalize Verdict
                    </button>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-amber-warn/40 bg-amber-warn/10 p-3">
                      <p className="text-xs font-semibold text-amber-warn">
                        Confirm {decision.toUpperCase()} verdict?{" "}
                        {decision === "substantiated"
                          ? "If this player is an Impostor they are neutralised; if innocent, they are restricted and you incur a penalty."
                          : "Closing as dismissed leaves the player active."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={deciding}
                          onClick={() => void handleSubmitVerdict()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-purple-accent px-3.5 py-2 text-xs font-semibold text-ink-primary disabled:opacity-50"
                        >
                          {deciding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Confirm Final Verdict
                        </button>
                        <button
                          type="button"
                          disabled={deciding}
                          onClick={() => setConfirmVerdict(false)}
                          className="rounded-lg border border-border-subtle bg-hull px-3.5 py-2 text-xs text-ink-secondary"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              </div>

              {/* Right Column: Scoped Case Evidence */}
              <section className="panel-card p-5 xl:col-span-3 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
                    <Database className="h-4 w-4 text-cyan-accent" />
                    Scoped Case Evidence ({activeInvestigation.evidence.length})
                  </h3>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Check items to cite in verdict
                  </span>
                </div>

                {activeInvestigation.evidence.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
                    No evidence records scoped to this case.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeInvestigation.evidence.map((ev) => {
                      const checked = selectedEvRefs.includes(ev.refCode);
                      const isOpen = openedEvId === ev.id;
                      return (
                        <div
                          key={ev.id}
                          className={cn(
                            "rounded-xl border bg-hull p-4 transition-colors",
                            checked ? "border-cyan-accent/55" : "border-border-subtle"
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex cursor-pointer items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleEvidenceRef(ev.refCode)}
                                className="h-4 w-4 accent-cyan-400"
                              />
                              <span className="font-mono text-xs font-bold text-cyan-accent">
                                {ev.refCode}
                              </span>
                              <span
                                className={cn(
                                  "rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase",
                                  SCOPE_BADGE[ev.accessScope] ?? SCOPE_BADGE.task_linked
                                )}
                              >
                                {ev.accessScope}
                              </span>
                              <span className="truncate text-sm font-medium text-ink-primary">
                                {ev.title}
                              </span>
                            </label>
                            <button
                              type="button"
                              onClick={() => setOpenedEvId(isOpen ? null : ev.id)}
                              className="rounded-lg border border-border-subtle bg-panel px-2.5 py-1 text-[11px] text-ink-secondary hover:text-cyan-accent"
                            >
                              {isOpen ? "Hide" : "Inspect"}
                            </button>
                          </div>
                          {isOpen && (
                            <pre className="mt-3 overflow-x-auto rounded-lg border border-border-subtle bg-void/70 p-3 font-mono text-[11px] leading-relaxed text-ink-secondary">
                              {JSON.stringify(ev.content, null, 2)}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* Bribe Offers Tab */}
      {activeTab === "bribes" && (
        <SecurityBribesPanel
          onResponded={async () => {
            await syncQueue(true);
          }}
        />
      )}

      {/* Case History Tab */}
      {activeTab === "history" && (
        <section className="panel-card p-5 sm:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-ink-primary">
            <History className="h-4 w-4 text-purple-accent" />
            Closed &amp; Expired Cases ({history.length})
          </h2>
          {history.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
              No finalized cases yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-border-subtle font-mono text-[11px] uppercase text-ink-muted">
                  <tr>
                    <th className="py-2 pr-4">Case</th>
                    <th className="py-2 pr-4">Reporter -&gt; Suspect</th>
                    <th className="py-2 pr-4">Category</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/50 font-mono">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4 font-bold text-cyan-accent">{item.caseCode}</td>
                      <td className="py-2.5 pr-4 text-ink-primary">
                        {item.reporterAnonymousId} -&gt; {item.reportedAnonymousId}
                      </td>
                      <td className="py-2.5 pr-4 text-ink-secondary">
                        {item.reasonCategory.replaceAll("_", " ")}
                      </td>
                      <td className="py-2.5 pr-4 uppercase text-ink-secondary">{item.status}</td>
                      <td className="py-2.5 uppercase text-purple-accent">
                        {item.investigationDecision ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}