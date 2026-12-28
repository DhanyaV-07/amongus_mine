"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import type { ParticipantReportsPayload } from "@/lib/services/report-service";
import type { ReportReasonCategory } from "@/lib/validations/security-phase5";
import { cn } from "@/lib/utils/cn";
import { playSfx } from "@/lib/audio/sfx";

interface ReportPanelProps {
  onReportSubmitted: () => Promise<void>;
}

const REASON_OPTIONS: { value: ReportReasonCategory; label: string }[] = [
  { value: "suspicious_request", label: "Suspicious Request" },
  { value: "impersonation", label: "Sender Impersonation" },
  { value: "false_amount", label: "Altered / False Amount" },
  { value: "pressure_tactic", label: "Urgency / Pressure Tactic" },
  { value: "duplicate_charge", label: "Duplicate Claim" },
  { value: "other", label: "Other Anomaly" },
];

const STATUS_BADGE: Record<string, string> = {
  open: "border-amber-warn/35 bg-amber-warn/10 text-amber-warn",
  claimed: "border-purple-accent/35 bg-purple-accent/10 text-purple-accent",
  closed: "border-green-verified/35 bg-green-verified/10 text-green-verified",
  expired: "border-red-alert/35 bg-red-alert/10 text-red-alert",
};

export function ReportPanel({ onReportSubmitted }: ReportPanelProps) {
  const [data, setData] = useState<ParticipantReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [reportedPlayerId, setReportedPlayerId] = useState("");
  const [relatedTaskId, setRelatedTaskId] = useState("");
  const [reasonCategory, setReasonCategory] = useState<ReportReasonCategory>("suspicious_request");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sirenActive, setSirenActive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/participant/reports");
        const json = (await res.json()) as ParticipantReportsPayload & { error?: string };
        if (cancelled) return;
        if (!res.ok || !json.targets) {
          setError(json.error ?? "Failed to load reporting status.");
        } else {
          setData(json);
        }
      } catch {
        if (!cancelled) setError("Network error while loading report form.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleConfirmSubmit() {
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/participant/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportedPlayerId,
          relatedTaskId: relatedTaskId || null,
          reasonCategory,
          reason: reason.trim(),
        }),
      });
      const json = (await res.json()) as {
        report?: ParticipantReportsPayload["ownReport"];
        error?: string;
      };
      if (!res.ok || !json.report) {
        setError(json.error ?? "Could not submit report.");
        setConfirming(false);
        return;
      }

      setData((prev) =>
        prev
          ? { ...prev, reportUsed: true, canSubmitReport: false, ownReport: json.report ?? null }
          : prev
      );
      setConfirming(false);
      setSirenActive(true);
      playSfx("alert");
      window.setTimeout(() => setSirenActive(false), 1850);
      setSuccess(`Case ${json.report.caseCode} filed and queued for Security review.`);
      await onReportSubmitted();
    } catch {
      setError("Network error while submitting report.");
    } finally {
      setSubmitting(false);
    }
  }

  function handlePreValidate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!reportedPlayerId) {
      setError("Select a suspect alias before continuing.");
      return;
    }
    if (reason.trim().length < 10) {
      setError("Write at least 10 characters explaining what looked suspicious.");
      return;
    }
    setConfirming(true);
  }

  if (loading) {
    return (
      <div className="panel-card flex items-center justify-center gap-2 py-12 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-amber-warn" />
        Loading report channel...
      </div>
    );
  }

  return (
    <section className={cn("panel-card p-5 sm:p-6 space-y-5", sirenActive && "animate-siren-flash")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            <ShieldAlert className="h-4 w-4 text-amber-warn" />
            Suspicious Activity Report Channel
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Every player holds exactly <span className="font-semibold text-ink-primary">1 report token</span>{" "}
            per game. Once filed, Security Officers receive the case in the shared investigation queue.
          </p>
        </div>

        <span
          className={cn(
            "rounded-full border px-3 py-1 font-mono text-[11px] font-semibold uppercase",
            data?.reportUsed
              ? "border-border-subtle bg-hull text-ink-muted"
              : "border-amber-warn/40 bg-amber-warn/10 text-amber-warn"
          )}
        >
          {data?.reportUsed ? "Token Used" : "1 Token Ready"}
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-alert/40 bg-red-alert/10 px-4 py-3 text-xs text-red-alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2 rounded-xl border border-green-verified/40 bg-green-verified/10 px-4 py-3 text-xs text-green-verified">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {data?.ownReport ? (
        <div className="rounded-xl border border-border-subtle bg-hull p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-cyan-accent">
                {data.ownReport.caseCode}
              </span>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase",
                  STATUS_BADGE[data.ownReport.status] ?? STATUS_BADGE.open
                )}
              >
                {data.ownReport.status}
              </span>
            </div>
            <time suppressHydrationWarning className="font-mono text-[11px] text-ink-muted">
              {new Date(data.ownReport.submittedAt).toLocaleString()}
            </time>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <p className="text-ink-secondary">
              Reported Alias:{" "}
              <span className="font-mono font-semibold text-ink-primary">
                {data.ownReport.reportedAnonymousId}
              </span>
            </p>
            <p className="text-ink-secondary">
              Category:{" "}
              <span className="font-mono text-ink-primary">
                {data.ownReport.reasonCategory.replaceAll("_", " ")}
              </span>
            </p>
            {data.ownReport.relatedTaskTitle && (
              <p className="sm:col-span-2 text-ink-secondary">
                Linked Mission:{" "}
                <span className="text-ink-primary">{data.ownReport.relatedTaskTitle}</span>
              </p>
            )}
          </div>

          <p className="rounded-lg border border-border-subtle bg-void/50 p-3 text-xs leading-relaxed text-ink-primary">
            {data.ownReport.reason}
          </p>
          <p className="text-xs font-medium text-cyan-accent">{data.ownReport.outcomeSummary}</p>
        </div>
      ) : (
        <form onSubmit={handlePreValidate} className="space-y-4">
          {!data?.canSubmitReport && (
            <div className="rounded-xl border border-amber-warn/35 bg-amber-warn/10 px-4 py-3 text-xs text-amber-warn">
              Reporting is currently unavailable (game must be active and your account must be active).
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                Suspect Public Alias
              </label>
              <select
                value={reportedPlayerId}
                onChange={(e) => {
                  setReportedPlayerId(e.target.value);
                  setConfirming(false);
                }}
                disabled={!data?.canSubmitReport || submitting}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 font-mono text-sm text-ink-primary disabled:opacity-60"
                required
              >
                <option value="">Select an alias...</option>
                {(data?.targets ?? []).map((t) => (
                  <option key={t.playerId} value={t.playerId}>
                    {t.anonymousPlayerId} {t.status === "restricted" ? "(restricted)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                Reason Category
              </label>
              <select
                value={reasonCategory}
                onChange={(e) => {
                  setReasonCategory(e.target.value as ReportReasonCategory);
                  setConfirming(false);
                }}
                disabled={!data?.canSubmitReport || submitting}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-sm text-ink-primary disabled:opacity-60"
              >
                {REASON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Related Mission (Optional)
            </label>
            <select
              value={relatedTaskId}
              onChange={(e) => setRelatedTaskId(e.target.value)}
              disabled={!data?.canSubmitReport || submitting}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-sm text-ink-primary disabled:opacity-60"
            >
              <option value="">None / General behavior</option>
              {(data?.tasks ?? []).map((t) => (
                <option key={t.taskId} value={t.taskId}>
                  Round {t.roundNumber} — {t.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Evidence-Based Summary (min 10 chars)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setConfirming(false);
              }}
              disabled={!data?.canSubmitReport || submitting}
              placeholder="Explain which record or claim looked inconsistent and why..."
              className="w-full rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted disabled:opacity-60"
              required
            />
          </div>

          {!confirming ? (
            <button
              type="submit"
              disabled={!data?.canSubmitReport || submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-warn px-5 py-2.5 text-sm font-semibold text-void hover:bg-amber-warn/90 disabled:opacity-50"
            >
              <ShieldAlert className="h-4 w-4" />
              Review &amp; File Report
            </button>
          ) : (
            <div className="rounded-xl border border-amber-warn/45 bg-amber-warn/10 p-4 space-y-3">
              <p className="text-xs font-semibold text-amber-warn">
                Confirm Filing — this consumes your only report token for this game and cannot be
                undone.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleConfirmSubmit()}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-warn px-4 py-2 text-xs font-semibold text-void hover:bg-amber-warn/90 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm &amp; Spend Token
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={submitting}
                  className="rounded-lg border border-border-subtle bg-hull px-4 py-2 text-xs text-ink-secondary hover:text-ink-primary"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </section>
  );
}