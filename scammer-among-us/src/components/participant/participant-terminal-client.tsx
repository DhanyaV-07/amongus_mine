"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Coins,
  FileSearch,
  History,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  Skull,
  Target,
  X,
} from "lucide-react";
import type {
  ParticipantTaskItem,
  ParticipantTasksPayload,
  SubmitTaskResult,
} from "@/lib/services/participant-task-service";
import type { ParticipantDashboardExtras } from "@/lib/services/participant-dashboard-service";
import type { GameStatus, PlayerStatus, TaskAction } from "@/types/game";
import { VerifyEvidenceDrawer } from "@/components/participant/verify-evidence-drawer";
import { ReportPanel } from "@/components/participant/report-panel";
import { ScammerOpsPanel } from "@/components/participant/scammer-ops-panel";
import { CrewmateAvatar } from "@/components/shared/crewmate-avatar";
import { SoundToggle } from "@/components/shared/sound-toggle";
import { ConfettiBurst } from "@/components/shared/confetti-burst";
import { playSfx } from "@/lib/audio/sfx";
import { cn } from "@/lib/utils/cn";

type TerminalTab = "missions" | "covert" | "report" | "ledger" | "briefing";
type MissionFilter = "open" | "completed" | "all";

interface ParticipantTerminalClientProps {
  initialTasks: ParticipantTasksPayload;
  initialExtras: ParticipantDashboardExtras;
}

const STATUS_BADGE: Record<GameStatus, string> = {
  lobby: "border-amber-warn/40 bg-amber-warn/10 text-amber-warn",
  active: "border-green-verified/40 bg-green-verified/10 text-green-verified",
  paused: "border-cyan-accent/40 bg-cyan-accent/10 text-cyan-accent",
  final_round: "border-purple-accent/40 bg-purple-accent/10 text-purple-accent",
  ended: "border-border-subtle bg-hull text-ink-secondary",
  ended_early: "border-red-alert/40 bg-red-alert/10 text-red-alert",
};

const PLAYER_STATUS_STYLE: Record<PlayerStatus, string> = {
  active: "border-green-verified/35 bg-green-verified/10 text-green-verified",
  restricted: "border-amber-warn/40 bg-amber-warn/10 text-amber-warn",
  neutralised: "border-red-alert/40 bg-red-alert/10 text-red-alert",
};

const ACTION_LABELS: Record<TaskAction, string> = {
  accept: "Accept",
  reject: "Reject",
  request_clarification: "Request Clarification",
  keep_pending: "Keep Pending",
  join: "Join",
  decline: "Decline",
};

const TX_TYPE_LABELS: Record<string, string> = {
  starting_balance: "Starting Credits",
  task_decision: "Mission Decision",
  research_bonus: "Verify Research Bonus",
  report_outcome: "Report Outcome",
  investigation_outcome: "Investigation Outcome",
  mission_reward: "Covert Mission Reward",
  bribe_transfer: "Private Offer Transfer",
  integrity_penalty: "Integrity Penalty",
  survival_bonus: "Round Survival Bonus",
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

function secondsLeft(targetIso: string | null, nowMs: number | null): number | null {
  if (!targetIso || nowMs === null) return null;
  const ms = Date.parse(targetIso);
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.ceil((ms - nowMs) / 1000));
}

function formatSigned(amount: number): string {
  if (amount > 0) return `+${amount.toLocaleString()}`;
  return amount.toLocaleString();
}

export function ParticipantTerminalClient({
  initialTasks,
  initialExtras,
}: ParticipantTerminalClientProps) {
  const [data, setData] = useState<ParticipantTasksPayload>(initialTasks);
  const [extras, setExtras] = useState<ParticipantDashboardExtras>(initialExtras);
  const [activeTab, setActiveTab] = useState<TerminalTab>("missions");
  const [filter, setFilter] = useState<MissionFilter>("open");

  const [nowMs, setNowMs] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [verifyTask, setVerifyTask] = useState<ParticipantTaskItem | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ title: string; result: SubmitTaskResult } | null>(null);
  const [scorePopup, setScorePopup] = useState<{ id: number; delta: number } | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [roundSplash, setRoundSplash] = useState<string | null>(null);
  const prevRoundRef = useRef(initialTasks.game.currentRound);
  const prevStatusRef = useRef(initialTasks.game.status);

  const { game, player, assignments } = data;
  const isLive = game.status === "active" || game.status === "final_round";
  const isEnded = game.status === "ended" || game.status === "ended_early";

  const syncAll = useCallback(async (silent = false) => {
    if (!silent) setSyncing(true);
    try {
      const [tasksRes, ledgerRes] = await Promise.all([
        fetch("/api/participant/tasks"),
        fetch("/api/participant/ledger"),
      ]);

      const [tasksJson, ledgerJson] = (await Promise.all([
        tasksRes.json(),
        ledgerRes.json(),
      ])) as [
        ParticipantTasksPayload & { error?: string },
        ParticipantDashboardExtras & { error?: string },
      ];

      if (tasksRes.ok && tasksJson.game && tasksJson.player) {
        setData(tasksJson);
      } else if (!silent) {
        setError(tasksJson.error ?? "Could not sync missions.");
      }

      if (ledgerRes.ok && ledgerJson.transactions) {
        setExtras(ledgerJson);
      } else if (!silent && !ledgerRes.ok) {
        setError(ledgerJson.error ?? "Could not sync credit history.");
      }
    } catch {
      if (!silent) {
        setError("Network error while syncing terminal.");
      }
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
      if (document.visibilityState === "visible" && submittingId === null) {
        void syncAll(true);
      }
    }, 25000);
    return () => window.clearInterval(interval);
  }, [isEnded, submittingId, syncAll]);

  async function handleSubmit(task: ParticipantTaskItem, action: TaskAction) {
    setError(null);
    setSubmittingId(task.assignmentId);

    try {
      const res = await fetch(`/api/participant/tasks/${task.assignmentId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as SubmitTaskResult & { error?: string };
      if (!res.ok || !json.feedback) {
        setError(json.error ?? "Submission failed.");
        return;
      }

      setReceipt({ title: task.title, result: json });
      setScorePopup({ id: Date.now(), delta: json.totalDelta });
      window.setTimeout(() => setScorePopup(null), 1400);
      if (json.isCorrect) {
        playSfx("correct");
        setShowConfetti(true);
        window.setTimeout(() => setShowConfetti(false), 1100);
      } else {
        playSfx("wrong");
      }
      await syncAll(true);
    } catch {
      setError("Network error while submitting decision.");
    } finally {
      setSubmittingId(null);
    }
  }

  const masterDisplay =
    game.status === "paused"
      ? formatClock(game.remainingGameSeconds)
      : game.status === "lobby"
        ? "Lobby"
        : isEnded
          ? "00:00"
          : formatClock(secondsLeft(game.masterEndsAt, nowMs));

  const roundTargetIso =
    game.status === "final_round" && game.finalRoundEndsAt
      ? game.finalRoundEndsAt
      : game.roundEndsAt;

  const roundDisplay =
    game.status === "paused"
      ? formatClock(game.remainingRoundSeconds)
      : game.status === "lobby"
        ? "—"
        : isEnded
          ? "00:00"
          : formatClock(secondsLeft(roundTargetIso, nowMs));

  const progressPct =
    player.targetBalance > 0
      ? Math.max(0, Math.min(100, Math.round((player.currentBalance / player.targetBalance) * 100)))
      : 0;

  const openTasks = assignments.filter((a) => a.status === "assigned");
  const completedTasks = assignments.filter((a) => a.status !== "assigned");
  const visibleTasks =
    filter === "open" ? openTasks : filter === "completed" ? completedTasks : assignments;

  const canActGlobally = isLive && player.status === "active";

  useEffect(() => {
    const prevRound = prevRoundRef.current;
    const prevStatus = prevStatusRef.current;
    prevRoundRef.current = game.currentRound;
    prevStatusRef.current = game.status;

    const enteredFinal = game.status === "final_round" && prevStatus !== "final_round";
    const advancedRound =
      (game.status === "active" || game.status === "final_round") &&
      game.currentRound > prevRound &&
      prevRound > 0;

    if (enteredFinal || advancedRound) {
      setRoundSplash(
        enteredFinal
          ? "FINAL COUNTDOWN!"
          : `ROUND ${game.currentRound} — NEW MISSIONS!`
      );
      playSfx("alert");
      const t = window.setTimeout(() => setRoundSplash(null), 2300);
      return () => window.clearTimeout(t);
    }
  }, [game.currentRound, game.status]);

  const roundSecondsRemaining =
    game.status === "paused"
      ? game.remainingRoundSeconds
      : isLive
        ? secondsLeft(roundTargetIso, nowMs)
        : null;
  const roundUrgent =
    isLive && roundSecondsRemaining !== null && roundSecondsRemaining <= 60;

  return (
    <div className="relative space-y-6">
      {showConfetti && <ConfettiBurst />}

      {roundSplash && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-void/55 backdrop-blur-[2px]"
          aria-live="assertive"
        >
          <div className="animate-round-splash rounded-3xl border-4 border-amber-warn bg-panel px-8 py-6 text-center shadow-[0_8px_0_#020617,0_0_48px_rgba(245,158,11,0.45)]">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.28em] text-cyan-accent">
              Incoming Transmission
            </p>
            <p className="mt-1 text-2xl font-extrabold tracking-tight text-amber-warn sm:text-4xl">
              {roundSplash}
            </p>
          </div>
        </div>
      )}

      <section className={cn("panel-card p-4 sm:p-5", game.status === "final_round" && "animate-pulse-red border-red-alert/60")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <CrewmateAvatar seed={player.anonymousPlayerId} size={38} className="shrink-0" />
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
              Round <span className="text-cyan-accent">{game.currentRound || "—"}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 font-mono text-xs text-ink-secondary">
              <Clock className="h-3.5 w-3.5 text-cyan-accent" />
              <span>Game:</span>
              <span className="font-bold text-cyan-accent">{masterDisplay}</span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-xs text-ink-secondary">
              <Clock className={cn("h-3.5 w-3.5", roundUrgent ? "animate-pulse text-red-alert" : "text-purple-accent")} />
              <span>{game.status === "final_round" ? "Final:" : "Round:"}</span>
              <span className={cn("font-bold", roundUrgent ? "animate-pulse text-red-alert" : "text-purple-accent")}>{roundDisplay}</span>
            </div>
            <SoundToggle />
            <button
              type="button"
              onClick={() => {
                playSfx("click");
                void syncAll(false);
              }}
              disabled={syncing}
              className="btn-arcade inline-flex items-center gap-1.5 rounded-xl border-2 border-border-subtle bg-hull px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:border-cyan-accent/50 hover:text-cyan-accent disabled:opacity-60"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
              Sync
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative rounded-xl border border-border-subtle bg-hull p-4">
            {scorePopup && (
              <span
                key={scorePopup.id}
                className={cn(
                  "animate-float-score pointer-events-none absolute right-3 top-2 font-mono text-lg font-extrabold",
                  scorePopup.delta >= 0 ? "text-green-verified" : "text-red-alert"
                )}
              >
                {scorePopup.delta >= 0 ? `+${scorePopup.delta}` : scorePopup.delta}
              </span>
            )}
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <Coins className="h-3.5 w-3.5 text-green-verified" />
              Credit Balance
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-green-verified">
              {player.currentBalance.toLocaleString()}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">Fictional game credits</p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <Target className="h-3.5 w-3.5 text-cyan-accent" />
              Personal Target
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-cyan-accent">
              {player.targetBalance.toLocaleString()}
            </p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full border border-border-subtle bg-panel">
              <div
                className="progress-striped h-full rounded-full bg-cyan-accent transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="mt-1 font-mono text-[10px] text-ink-muted">{progressPct}% of target</p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-warn" />
              Report Token
            </p>
            <p
              className={cn(
                "mt-1 font-mono text-xl font-bold",
                player.reportUsed ? "text-ink-muted" : "text-amber-warn"
              )}
            >
              {player.reportUsed ? "USED" : "1 READY"}
            </p>
            <button
              type="button"
              onClick={() => setActiveTab("report")}
              className="mt-0.5 text-xs text-cyan-accent hover:underline"
            >
              {player.reportUsed ? "View filed case ->" : "Open report form ->"}
            </button>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <Shield className="h-3.5 w-3.5 text-purple-accent" />
              Account Status
            </p>
            <div className="mt-1.5">
              <span
                className={cn(
                  "inline-flex rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold uppercase",
                  PLAYER_STATUS_STYLE[player.status] ?? PLAYER_STATUS_STYLE.active
                )}
              >
                {player.status}
              </span>
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-ink-muted">
              Public ID: <span className="text-ink-secondary">{player.anonymousPlayerId}</span>
            </p>
          </div>
        </div>
      </section>

      {game.status === "lobby" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-warn/35 bg-amber-warn/10 px-4 py-3 text-sm text-amber-warn">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Waiting in Lobby for the Game Master to launch Round 1.</span>
        </div>
      )}

      {game.status === "paused" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-cyan-accent/40 bg-cyan-accent/10 px-4 py-3 text-sm text-cyan-accent">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Simulation paused by Host. All timers and submissions are frozen.</span>
        </div>
      )}

      {player.status === "restricted" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-warn/45 bg-amber-warn/10 px-4 py-3 text-sm text-amber-warn">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Your terminal is currently restricted pending review. Submissions and reporting are locked.
          </span>
        </div>
      )}

      {player.status === "neutralised" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-alert/45 bg-red-alert/10 px-4 py-3 text-sm text-red-alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            You have been neutralised from active play. History and ledger entries remain readable.
          </span>
        </div>
      )}

      {isEnded && (
        <div className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-panel px-4 py-3 text-sm text-ink-secondary">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-accent" />
          <span>This session has ended. All feedback and ledger records remain available.</span>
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

      {receipt && (
        <div
          key={`${receipt.title}-${receipt.result.newBalance}`}
          role="status"
          className={cn(
            "rounded-2xl border-2 p-4 sm:p-5 space-y-2.5 shadow-[0_5px_0_#020617]",
            receipt.result.isCorrect
              ? "animate-pop-in border-green-verified/55 bg-green-verified/15"
              : "animate-shake-wrong border-red-alert/55 bg-red-alert/15"
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {receipt.result.isCorrect ? (
                <CheckCircle2 className="h-5 w-5 text-green-verified" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-red-alert" />
              )}
              <span
                className={cn(
                  "text-sm font-bold",
                  receipt.result.isCorrect ? "text-green-verified" : "text-red-alert"
                )}
              >
                {receipt.result.isCorrect ? "Sound Decision" : "Misjudgment"} — {receipt.title}
              </span>
              <span className="rounded-full border border-border-subtle bg-void/60 px-2.5 py-0.5 font-mono text-xs font-semibold text-ink-primary">
                {formatSigned(receipt.result.totalDelta)} credits
              </span>
              {receipt.result.researchBonusAwarded && (
                <span className="rounded-full border border-cyan-accent/40 bg-cyan-accent/15 px-2.5 py-0.5 font-mono text-[11px] text-cyan-accent">
                  +{receipt.result.researchBonusAmount} Verify Bonus
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setReceipt(null)}
              aria-label="Dismiss receipt"
              className="text-ink-muted hover:text-ink-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs leading-relaxed text-ink-primary">
            {receipt.result.feedback.feedbackExplanation}
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-ink-secondary">
            <span>
              Submitted:{" "}
              <span className="font-mono text-ink-primary">
                {ACTION_LABELS[receipt.result.submittedAction]}
              </span>
            </span>
            <span>
              Expected:{" "}
              <span className="font-mono text-ink-primary">
                {ACTION_LABELS[receipt.result.feedback.expectedAction]}
              </span>
            </span>
            <span>
              New Balance:{" "}
              <span className="font-mono font-semibold text-green-verified">
                {receipt.result.newBalance.toLocaleString()}
              </span>
            </span>
          </div>
          <p className="text-[11px] text-ink-secondary">
            <span className="font-semibold text-cyan-accent">Takeaway:</span>{" "}
            {receipt.result.feedback.learningNote}{" "}
            <span className="font-mono text-ink-muted">
              ({receipt.result.feedback.evidencePathHint})
            </span>
          </p>
        </div>
      )}

      <nav
        aria-label="Crew terminal sections"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border-subtle bg-panel p-1.5"
      >
        <button
          type="button"
          onClick={() => setActiveTab("missions")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
            activeTab === "missions"
              ? "border-cyan-accent/40 bg-cyan-accent/15 text-cyan-accent"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <FileSearch className="h-3.5 w-3.5" />
          Missions ({openTasks.length} Open)
        </button>

        {extras.role === "scammer" && (
          <button
            type="button"
            onClick={() => {
              playSfx("click");
              setActiveTab("covert");
            }}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 rounded-xl border-2 px-3.5 py-2 text-xs font-semibold transition-colors",
              activeTab === "covert"
                ? "animate-pulse-red border-red-alert/70 bg-red-alert/20 text-red-alert"
                : "border-red-alert/30 text-red-alert/90 hover:bg-red-alert/10"
            )}
          >
            <Skull className="h-3.5 w-3.5" />
            Covert Ops &amp; Bribes
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab("report")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
            activeTab === "report"
              ? "border-amber-warn/45 bg-amber-warn/15 text-amber-warn"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          Report Player ({player.reportUsed ? "Used" : "1 Ready"})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("ledger")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
            activeTab === "ledger"
              ? "border-cyan-accent/40 bg-cyan-accent/15 text-cyan-accent"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <History className="h-3.5 w-3.5" />
          Credit History ({extras.transactions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("briefing")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
            activeTab === "briefing"
              ? "border-cyan-accent/40 bg-cyan-accent/15 text-cyan-accent"
              : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
          )}
        >
          <Bell className="h-3.5 w-3.5" />
          Briefing &amp; Alerts ({extras.notifications.length})
        </button>
      </nav>

      {activeTab === "missions" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "open", label: `Open (${openTasks.length})` },
                { id: "completed", label: `Completed (${completedTasks.length})` },
                { id: "all", label: `All (${assignments.length})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={cn(
                  "rounded-full border px-3 py-1 font-mono text-xs transition-colors",
                  filter === pill.id
                    ? "border-cyan-accent/45 bg-cyan-accent/15 text-cyan-accent"
                    : "border-border-subtle bg-panel text-ink-secondary hover:text-ink-primary"
                )}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {visibleTasks.length === 0 ? (
            <div className="panel-card px-6 py-10 text-center text-sm text-ink-muted">
              {filter === "open"
                ? game.status === "lobby"
                  ? "No missions yet — waiting for the Host to launch Round 1."
                  : "No open missions right now."
                : "No missions match this filter yet."}
            </div>
          ) : (
            <div className="space-y-4">
              {visibleTasks.map((task) => {
                const taskSeconds =
                  game.status === "paused"
                    ? task.remainingSecondsAtPause
                    : secondsLeft(task.deadlineAt, nowMs);
                const expired =
                  task.status === "assigned" &&
                  isLive &&
                  nowMs !== null &&
                  Date.parse(task.deadlineAt) < nowMs;
                const canSubmitThis = canActGlobally && task.status === "assigned" && !expired;
                const isSubmittingThis = submittingId === task.assignmentId;

                return (
                  <article key={task.assignmentId} className="panel-card p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-border-subtle bg-hull px-2 py-0.5 font-mono text-[10px] text-ink-secondary">
                            Round {task.roundNumber}
                          </span>
                          <span className="rounded-full border border-border-subtle bg-hull px-2 py-0.5 font-mono text-[10px] uppercase text-ink-muted">
                            {task.mandatory ? "Mandatory" : "Optional"}
                          </span>
                          {task.status !== "assigned" && (
                            <span
                              className={cn(
                                "rounded-full border-2 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider",
                                task.status === "submitted"
                                  ? "animate-stamp-pop border-green-verified/65 bg-green-verified/15 text-green-verified"
                                  : "border-cyan-accent/35 bg-cyan-accent/10 text-cyan-accent"
                              )}
                            >
                              {task.status === "submitted" ? "VERIFIED" : task.status}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-bold text-ink-primary">{task.title}</h3>
                        <p className="font-mono text-xs text-ink-muted">
                          From: <span className="text-ink-secondary">{task.senderDisplay}</span>
                        </p>
                      </div>

                      {task.status === "assigned" && (
                        <div
                          className={cn(
                            "shrink-0 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold",
                            expired
                              ? "border-red-alert/45 bg-red-alert/10 text-red-alert"
                              : taskSeconds !== null && taskSeconds <= 30
                                ? "border-red-alert/40 bg-red-alert/10 text-red-alert"
                                : taskSeconds !== null && taskSeconds <= 120
                                  ? "border-amber-warn/40 bg-amber-warn/10 text-amber-warn"
                                  : "border-border-subtle bg-hull text-ink-secondary"
                          )}
                        >
                          {expired
                            ? "EXPIRED"
                            : game.status === "paused"
                              ? `PAUSED (${formatClock(taskSeconds)})`
                              : formatClock(taskSeconds)}
                        </div>
                      )}
                    </div>

                    <p className="text-sm leading-relaxed text-ink-secondary">{task.description}</p>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-hull px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <FileSearch className="h-4 w-4 text-cyan-accent" />
                        <span className="font-mono text-ink-primary">
                          {task.verifiedEvidenceCount}/{task.accessibleEvidenceCount} records verified
                        </span>
                        {task.status === "assigned" && (
                          <span className="text-ink-muted">
                            {task.hasViewedEvidence
                              ? "· Eligible for Verify bonus if correct"
                              : "· Open Verify before submitting for bonus credit"}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setVerifyTask(task)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-accent/45 bg-cyan-accent/15 px-3 py-1.5 text-xs font-semibold text-cyan-accent hover:bg-cyan-accent/25"
                      >
                        <FileSearch className="h-3.5 w-3.5" />
                        Verify
                      </button>
                    </div>

                    {task.status === "assigned" && (
                      <div className="space-y-2">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                          Choose Your Response
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {task.availableActions.map((action) => (
                            <button
                              key={action}
                              type="button"
                              disabled={!canSubmitThis || isSubmittingThis}
                              onClick={() => void handleSubmit(task, action)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-hull px-4 py-2 text-xs font-semibold text-ink-primary transition-colors hover:border-cyan-accent/45 hover:bg-panel-elevated disabled:opacity-45"
                            >
                              {isSubmittingThis && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              {ACTION_LABELS[action] ?? action}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {task.status !== "assigned" && task.feedback && (
                      <div
                        className={cn(
                          "rounded-xl border p-4 space-y-2",
                          task.feedback.isCorrect
                            ? "border-green-verified/30 bg-green-verified/5"
                            : "border-red-alert/30 bg-red-alert/5"
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={cn(
                              "font-semibold",
                              task.feedback.isCorrect ? "text-green-verified" : "text-red-alert"
                            )}
                          >
                            {task.feedback.isCorrect ? "Sound Decision" : "Misjudgment"}
                          </span>
                          <span className="font-mono text-ink-primary">
                            ({formatSigned(task.feedback.scoreAwarded)} base)
                          </span>
                          {task.feedback.researchBonusAwarded && (
                            <span className="rounded-full border border-cyan-accent/35 bg-cyan-accent/10 px-2 py-0.5 font-mono text-[10px] text-cyan-accent">
                              Verify Bonus Earned
                            </span>
                          )}
                          {task.submittedAction && (
                            <span className="text-ink-muted">
                              · You chose{" "}
                              <span className="font-mono text-ink-secondary">
                                {ACTION_LABELS[task.submittedAction]}
                              </span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-ink-secondary">
                          {task.feedback.feedbackExplanation}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          <span className="font-semibold text-cyan-accent">Takeaway:</span>{" "}
                          {task.feedback.learningNote} ·{" "}
                          <span className="font-mono">{task.feedback.evidencePathHint}</span>
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "report" && (
        <ReportPanel onReportSubmitted={() => syncAll(true)} />
      )}

      {activeTab === "ledger" && (
        <section className="panel-card p-5 sm:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-ink-primary">
            <History className="h-4 w-4 text-cyan-accent" />
            Immutable Credit Ledger ({extras.transactions.length})
          </h2>

          {extras.transactions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
              No credit transactions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="border-b border-border-subtle font-mono text-[11px] uppercase text-ink-muted">
                  <tr>
                    <th className="py-2 pr-4">Time</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Reason</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/50">
                  {extras.transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-panel-elevated/35">
                      <td className="py-2.5 pr-4 font-mono text-ink-muted">
                        <time suppressHydrationWarning>
                          {new Date(tx.createdAt).toLocaleString()}
                        </time>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-ink-secondary">
                        {TX_TYPE_LABELS[tx.transactionType] ?? tx.transactionType}
                      </td>
                      <td className="py-2.5 pr-4 text-ink-primary">{tx.reason}</td>
                      <td
                        className={cn(
                          "py-2.5 text-right font-mono font-bold",
                          tx.amount >= 0 ? "text-green-verified" : "text-red-alert"
                        )}
                      >
                        {formatSigned(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "briefing" && (
        <div className="grid gap-6 lg:grid-cols-5">
          <section className="panel-card p-5 sm:p-6 lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
                <Shield className="h-4 w-4 text-purple-accent" />
                Confidential Role Briefing
              </h2>
              <span className="rounded-full border border-red-alert/35 bg-red-alert/10 px-2 py-0.5 font-mono text-[10px] uppercase text-red-alert">
                Private
              </span>
            </div>
            <p className="font-mono text-lg font-bold text-purple-accent">{extras.roleLabel}</p>
            <p className="text-sm leading-relaxed text-ink-secondary">{extras.roleBriefing}</p>
            <p className="border-t border-border-subtle pt-3 text-xs text-ink-muted">
              Do not share your role screen or passcode. Other players only see your public alias{" "}
              <span className="font-mono text-cyan-accent">{player.anonymousPlayerId}</span>.
            </p>
          </section>

          <section className="panel-card p-5 sm:p-6 lg:col-span-3">
            <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-ink-primary">
              <Bell className="h-4 w-4 text-cyan-accent" />
              System Alerts ({extras.notifications.length})
            </h2>
            {extras.notifications.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
                No alerts yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {extras.notifications.map((n) => (
                  <div key={n.id} className="rounded-xl border border-border-subtle bg-hull p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ink-primary">{n.title}</p>
                      <time
                        suppressHydrationWarning
                        className="font-mono text-[10px] text-ink-muted"
                      >
                        {new Date(n.createdAt).toLocaleString()}
                      </time>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "covert" && extras.role === "scammer" && (
        <ScammerOpsPanel
          onBalanceChanged={async () => {
            await syncAll(true);
          }}
        />
      )}

      {verifyTask && (
        <VerifyEvidenceDrawer
          key={verifyTask.assignmentId}
          assignmentId={verifyTask.assignmentId}
          taskTitle={verifyTask.title}
          onClose={() => setVerifyTask(null)}
          onEvidenceViewed={async () => {
            await syncAll(true);
          }}
        />
      )}
    </div>
  );
}