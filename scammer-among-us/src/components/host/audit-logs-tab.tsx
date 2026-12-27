"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, RefreshCw, ScrollText } from "lucide-react";
import type { AuditLogEntry } from "@/lib/services/host-controls-service";

interface AuditLogsTabProps {
  gameId: string;
  logs: AuditLogEntry[];
  onLogsUpdated: (logs: AuditLogEntry[]) => void;
  onError: (message: string) => void;
}

const KNOWN_EVENT_TYPES = [
  "game_created",
  "roster_imported",
  "role_assigned_manual",
  "roles_randomized",
  "settings_updated",
  "evidence_created",
  "evidence_updated",
  "evidence_deleted",
  "task_created",
  "task_updated",
  "task_deleted",
  "starter_bank_seeded",
  "game_started",
  "game_paused",
  "game_resumed",
  "game_ended_early",
];

export function AuditLogsTab({
  gameId,
  logs,
  onLogsUpdated,
  onError,
}: AuditLogsTabProps) {
  const [eventTypeFilter, setEventTypeFilter] = useState("");
  const [limit, setLimit] = useState("100");
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const eventOptions = Array.from(
    new Set([...KNOWN_EVENT_TYPES, ...logs.map((l) => l.eventType)])
  ).sort();

  async function fetchLogs(nextEventType: string, nextLimit: string) {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: nextLimit });
      if (nextEventType) qs.set("eventType", nextEventType);
      const response = await fetch(`/api/host/games/${gameId}/audit-logs?${qs.toString()}`);
      const data = (await response.json()) as { logs?: AuditLogEntry[]; error?: string };
      if (!response.ok || !data.logs) {
        onError(data.error ?? "Failed to load audit logs.");
        return;
      }
      onLogsUpdated(data.logs);
    } catch {
      onError("Network error while fetching audit logs.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel-card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
          <ScrollText className="h-4 w-4 text-cyan-accent" />
          Game Audit Logs ({logs.length})
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by event type"
            value={eventTypeFilter}
            onChange={(e) => {
              const val = e.target.value;
              setEventTypeFilter(val);
              void fetchLogs(val, limit);
            }}
            className="rounded-lg border border-border-subtle bg-hull px-3 py-1.5 font-mono text-xs text-ink-primary focus:border-cyan-accent focus:outline-none"
          >
            <option value="">All events</option>
            {eventOptions.map((ev) => (
              <option key={ev} value={ev}>
                {ev}
              </option>
            ))}
          </select>

          <select
            aria-label="Row limit"
            value={limit}
            onChange={(e) => {
              const val = e.target.value;
              setLimit(val);
              void fetchLogs(eventTypeFilter, val);
            }}
            className="rounded-lg border border-border-subtle bg-hull px-3 py-1.5 font-mono text-xs text-ink-primary focus:border-cyan-accent focus:outline-none"
          >
            <option value="50">Last 50</option>
            <option value="100">Last 100</option>
            <option value="200">Last 200</option>
          </select>

          <button
            type="button"
            onClick={() => void fetchLogs(eventTypeFilter, limit)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-hull px-3 py-1.5 text-xs text-ink-secondary hover:border-cyan-accent/40 hover:text-cyan-accent disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Refresh
          </button>
        </div>
      </div>

      {logs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
          No audit log entries match the current filter.
        </p>
      ) : (
        <div className="space-y-2">
          {logs.map((entry) => {
            const expanded = expandedId === entry.id;
            return (
              <div
                key={entry.id}
                className="overflow-hidden rounded-xl border border-border-subtle bg-hull"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : entry.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-panel-elevated/40"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <span className="rounded-md border border-cyan-accent/30 bg-cyan-accent/10 px-2 py-0.5 font-mono text-[11px] text-cyan-accent">
                      {entry.eventType}
                    </span>
                    <time
                      suppressHydrationWarning
                      className="font-mono text-xs text-ink-muted"
                    >
                      {new Date(entry.createdAt).toLocaleString()}
                    </time>
                  </div>
                  <span className="shrink-0 text-ink-muted">
                    {expanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </button>
                {expanded && (
                  <div className="border-t border-border-subtle bg-void/70 px-4 py-3">
                    <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-ink-secondary">
                      {JSON.stringify(entry.eventData, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}