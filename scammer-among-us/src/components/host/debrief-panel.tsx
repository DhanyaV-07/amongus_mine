"use client";

import { useEffect, useState } from "react";
import { Award, Download, Loader2, RefreshCw } from "lucide-react";
import type { HostDebriefPayload } from "@/lib/services/debrief-service";
import { cn } from "@/lib/utils/cn";

function csvCell(v: string | number | boolean): string {
  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function HostDebriefPanel({ gameId }: { gameId: string }) {
  const [data, setData] = useState<HostDebriefPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDebrief() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/host/games/${gameId}/debrief`);
      const json = (await res.json()) as { debrief?: HostDebriefPayload; error?: string };
      if (!res.ok || !json.debrief) {
        setError(json.error ?? "Failed to load debrief.");
      } else {
        setData(json.debrief);
      }
    } catch {
      setError("Network error while loading debrief.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch(`/api/host/games/${gameId}/debrief`);
        const json = (await res.json()) as { debrief?: HostDebriefPayload; error?: string };
        if (cancelled) return;
        if (!res.ok || !json.debrief) {
          setError(json.error ?? "Failed to load debrief.");
        } else {
          setData(json.debrief);
        }
      } catch {
        if (!cancelled) setError("Network error while loading debrief.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [gameId]);

  function exportCsv() {
    if (!data) return;
    const header = [
      "Rank",
      "Alias",
      "Roll_ID",
      "Name",
      "Role",
      "Status",
      "Credits",
      "Target",
      "Target_Reached",
      "Submitted_Tasks",
      "Ignored_Tasks",
    ].join(",");
    const rows = data.standings.map((r, i) =>
      [
        csvCell(i + 1),
        csvCell(r.anonymousPlayerId),
        csvCell(r.participantIdentifier),
        csvCell(r.displayName),
        csvCell(r.role),
        csvCell(r.status),
        csvCell(r.currentBalance),
        csvCell(r.targetBalance),
        csvCell(r.targetReached),
        csvCell(r.submittedTasks),
        csvCell(r.ignoredTasks),
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n") + "\n"], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `debrief-${data.gameId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading && !data) {
    return (
      <div className="panel-card flex items-center justify-center gap-2 py-12 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-cyan-accent" />
        Compiling debrief summary...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="panel-card p-6 text-sm text-red-alert">
        {error ?? "Debrief unavailable."}
      </div>
    );
  }

  return (
    <section className="panel-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            <Award className="h-4 w-4 text-amber-warn" />
            Post-Game Debrief &amp; Outcomes
          </h2>
          <p className="text-xs text-ink-muted">
            {data.gameName} · Status: {data.status.replaceAll("_", " ").toUpperCase()} · Round{" "}
            {data.currentRound}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadDebrief()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-secondary hover:text-cyan-accent"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-accent px-3.5 py-2 text-xs font-semibold text-void hover:bg-cyan-accent/90"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 font-mono">
        <div className="rounded-xl border border-border-subtle bg-hull p-3.5">
          <p className="text-[10px] uppercase text-ink-muted">Targets Hit</p>
          <p className="mt-1 text-xl font-bold text-green-verified">
            {data.targetsReachedCount}/{data.totalPlayers}
          </p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-hull p-3.5">
          <p className="text-[10px] uppercase text-ink-muted">Neutralised</p>
          <p className="mt-1 text-xl font-bold text-red-alert">{data.neutralisedCount}</p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-hull p-3.5">
          <p className="text-[10px] uppercase text-ink-muted">Reports Filed</p>
          <p className="mt-1 text-xl font-bold text-amber-warn">{data.totalReports}</p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-hull p-3.5">
          <p className="text-[10px] uppercase text-ink-muted">Cases Closed / Exp</p>
          <p className="mt-1 text-xl font-bold text-purple-accent">
            {data.completedInvestigations}/{data.expiredInvestigations}
          </p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-hull p-3.5">
          <p className="text-[10px] uppercase text-ink-muted">Bribes Accepted</p>
          <p className="mt-1 text-xl font-bold text-cyan-accent">{data.acceptedBribesCount}</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="border-b border-border-subtle font-mono text-[11px] uppercase text-ink-muted">
            <tr>
              <th className="py-2 pr-3">#</th>
              <th className="py-2 pr-3">Alias</th>
              <th className="py-2 pr-3">Participant</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3 text-right">Balance</th>
              <th className="py-2 pr-3 text-right">Target</th>
              <th className="py-2">Missions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle/50 font-mono">
            {data.standings.map((row, idx) => (
              <tr key={row.playerId}>
                <td className="py-2.5 pr-3 text-ink-muted">{idx + 1}</td>
                <td className="py-2.5 pr-3 font-bold text-cyan-accent">
                  {row.anonymousPlayerId}
                </td>
                <td className="py-2.5 pr-3 text-ink-primary">
                  {row.displayName} ({row.participantIdentifier})
                </td>
                <td className="py-2.5 pr-3 uppercase text-purple-accent">
                  {row.role.replaceAll("_", " ")}
                </td>
                <td
                  className={cn(
                    "py-2.5 pr-3 uppercase",
                    row.status === "neutralised"
                      ? "text-red-alert"
                      : row.status === "restricted"
                        ? "text-amber-warn"
                        : "text-green-verified"
                  )}
                >
                  {row.status}
                </td>
                <td className="py-2.5 pr-3 text-right font-bold text-green-verified">
                  {row.currentBalance.toLocaleString()}
                </td>
                <td className="py-2.5 pr-3 text-right text-ink-secondary">
                  {row.targetBalance.toLocaleString()} {row.targetReached ? "✓" : ""}
                </td>
                <td className="py-2.5 text-ink-muted">
                  {row.submittedTasks} done · {row.ignoredTasks} missed
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}