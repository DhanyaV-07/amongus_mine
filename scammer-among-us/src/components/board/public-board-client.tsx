"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Clock,
  Coins,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trophy,
  Users,
} from "lucide-react";
import type { PublicBoardPayload } from "@/lib/services/public-board-service";
import type { GameStatus } from "@/types/game";
import { CrewmateAvatar } from "@/components/shared/crewmate-avatar";
import { cn } from "@/lib/utils/cn";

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

function secondsLeft(targetIso: string | null, nowMs: number | null): number | null {
  if (!targetIso || nowMs === null) return null;
  const ms = Date.parse(targetIso);
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.ceil((ms - nowMs) / 1000));
}

export function PublicBoardClient({ initialData }: { initialData: PublicBoardPayload }) {
  const [data, setData] = useState<PublicBoardPayload>(initialData);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);

  const board = data.board;
  const isLive = board?.status === "active" || board?.status === "final_round";
  const isEnded = board?.status === "ended" || board?.status === "ended_early";

  const refreshBoard = useCallback(async (gameId?: string, silent = false) => {
    if (!silent) setSyncing(true);
    try {
      const qs = gameId ? `?gameId=${encodeURIComponent(gameId)}` : "";
      const res = await fetch(`/api/board${qs}`);
      const json = (await res.json()) as PublicBoardPayload;
      if (res.ok && json.games) {
        setData(json);
      }
    } finally {
      if (!silent) setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!isLive) return;
    const raf = window.requestAnimationFrame(() => setNowMs(Date.now()));
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearInterval(timer);
    };
  }, [isLive]);

  useEffect(() => {
    if (!board || isEnded) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshBoard(board.game_id, true);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [board, isEnded, refreshBoard]);

  if (!board) {
    return (
      <section className="panel-card p-10 text-center text-sm text-ink-muted">
        No game sessions found yet. Once the Host creates a lobby, live spectator telemetry appears here.
      </section>
    );
  }

  const roundIso =
    board.status === "final_round" && board.final_round_ends_at
      ? board.final_round_ends_at
      : board.round_ends_at;
  const roundSeconds =
    board.status === "paused"
      ? board.remaining_round_seconds
      : board.status === "lobby"
        ? null
        : isEnded
          ? 0
          : secondsLeft(roundIso, nowMs);

  return (
    <div className="space-y-6">
      <section className="panel-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-cyan-accent">
              <Radio className={cn("h-3.5 w-3.5", isLive && "animate-pulse text-green-verified")} />
              Spectator Feed
            </span>
            <select
              aria-label="Select session for spectator board"
              value={board.game_id}
              onChange={(e) => void refreshBoard(e.target.value, false)}
              className="rounded-xl border border-border-subtle bg-hull px-3 py-1.5 text-sm text-ink-primary"
            >
              {data.games.map((g) => (
                <option key={g.gameId} value={g.gameId}>
                  {g.gameName} — {g.status.replaceAll("_", " ").toUpperCase()} (R{g.currentRound})
                </option>
              ))}
            </select>
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase",
                STATUS_BADGE[board.status]
              )}
            >
              {board.status.replaceAll("_", " ")}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void refreshBoard(board.game_id, false)}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-hull px-3.5 py-2 text-xs font-medium text-ink-secondary hover:border-cyan-accent/40 hover:text-cyan-accent disabled:opacity-60"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
            Sync Board
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-purple-accent" />
              Round {board.current_round || 1} Clock
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-purple-accent">
              {board.status === "paused" ? `PAUSED ${formatClock(roundSeconds)}` : formatClock(roundSeconds)}
            </p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <Users className="h-3.5 w-3.5 text-green-verified" />
              Active Participants
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-green-verified">
              {board.active_participant_count}
            </p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <ShieldAlert className="h-3.5 w-3.5 text-red-alert" />
              Neutralised / Active Threats
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-ink-primary">
              {board.neutralised_count}{" "}
              <span className="text-sm font-normal text-ink-muted">
                / {board.active_scammer_count} active
              </span>
            </p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-hull p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink-muted">
              <Coins className="h-3.5 w-3.5 text-cyan-accent" />
              Credit Volume
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-cyan-accent">
              {board.aggregate_credit_volume.toLocaleString()}
            </p>
          </div>
        </div>
      </section>

      <section className="panel-card p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            <Trophy className="h-4 w-4 text-amber-warn" />
            Anonymized Standings ({data.leaderboard.length})
          </h2>
          <span className="flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
            <Activity className="h-3.5 w-3.5 text-green-verified" />
            Public aliases only · no roles exposed
          </span>
        </div>

        {data.leaderboard.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
            No participants enrolled in this session yet.
          </p>
        ) : (
          <div className="space-y-6">
            {/* Cartoon Top-3 Podium */}
            {data.leaderboard.length >= 3 && (
              <div className="grid grid-cols-3 items-end gap-3 pt-4">
                {[
                  { row: data.leaderboard[1], rank: 2, ring: "border-slate-300/60 bg-slate-300/10", badge: "text-slate-200", height: "py-4" },
                  { row: data.leaderboard[0], rank: 1, ring: "border-amber-warn/70 bg-amber-warn/15", badge: "text-amber-warn", height: "py-6" },
                  { row: data.leaderboard[2], rank: 3, ring: "border-orange-400/60 bg-orange-400/10", badge: "text-orange-300", height: "py-3" },
                ].map(({ row, rank, ring, badge, height }) => (
                  <div
                    key={row.anonymous_player_id}
                    className={cn(
                      "animate-pop-in flex flex-col items-center rounded-2xl border-2 px-2 text-center shadow-[0_5px_0_#020617]",
                      ring,
                      height
                    )}
                  >
                    <CrewmateAvatar
                      seed={row.anonymous_player_id}
                      size={rank === 1 ? 60 : 46}
                      isLeader={rank === 1}
                      className={rank === 1 ? "animate-float-bob" : "animate-float-bob-slow"}
                    />
                    <span className={cn("mt-1 font-mono text-xs font-extrabold", badge)}>
                      #{rank}
                    </span>
                    <span className="truncate font-mono text-xs font-bold text-ink-primary sm:text-sm">
                      {row.anonymous_player_id}
                    </span>
                    <span className="font-mono text-xs font-extrabold text-green-verified sm:text-sm">
                      {row.current_balance.toLocaleString()} cr
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="border-b border-border-subtle font-mono text-[11px] uppercase text-ink-muted">
                  <tr>
                    <th className="py-2 pr-4">Rank</th>
                    <th className="py-2 pr-4">Crewmate</th>
                    <th className="py-2 text-right">Credits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/50 font-mono">
                  {data.leaderboard.map((row, idx) => (
                    <tr
                      key={row.anonymous_player_id}
                      className="transition-colors hover:bg-panel-elevated/45"
                    >
                      <td className="py-2.5 pr-4 font-bold text-ink-muted">#{idx + 1}</td>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2.5">
                          <CrewmateAvatar
                            seed={row.anonymous_player_id}
                            size={30}
                            isLeader={idx === 0}
                          />
                          <span className="font-semibold text-cyan-accent">
                            {row.anonymous_player_id}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-bold text-green-verified">
                        {row.current_balance.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}