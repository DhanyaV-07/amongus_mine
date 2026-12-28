"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileSearch,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  ParticipantEvidenceListItem,
  ParticipantEvidenceViewResult,
} from "@/lib/services/participant-task-service";
import type { EvidenceType } from "@/types/game";
import { cn } from "@/lib/utils/cn";

interface VerifyEvidenceDrawerProps {
  assignmentId: string;
  taskTitle: string;
  onClose: () => void;
  onEvidenceViewed: (assignmentId: string) => Promise<void>;
}

const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  group_discussion: "Group Discussion",
  expense_record: "Expense Record",
  official_notice: "Official Notice",
  account_activity: "Account Activity",
  profile_directory: "Profile Directory",
  task_history: "Task History",
  event_board: "Event Board",
};

function formatFieldLabel(key: string): string {
  return key
    .replaceAll("_", " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" || typeof value === "number") return String(value);
  return JSON.stringify(value, null, 2);
}

export function VerifyEvidenceDrawer({
  assignmentId,
  taskTitle,
  onClose,
  onEvidenceViewed,
}: VerifyEvidenceDrawerProps) {
  const [items, setItems] = useState<ParticipantEvidenceListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<ParticipantEvidenceViewResult["evidence"] | null>(
    null
  );
  const [accessNotice, setAccessNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadList() {
      try {
        const res = await fetch(`/api/participant/tasks/${assignmentId}/evidence`);
        const data = (await res.json()) as {
          evidence?: ParticipantEvidenceListItem[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.evidence) {
          setError(data.error ?? "Could not load evidence list.");
        } else {
          setItems(data.evidence);
        }
      } catch {
        if (!cancelled) {
          setError("Network error while loading evidence.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadList();
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function handleInspect(evidenceId: string) {
    setError(null);
    setAccessNotice(null);
    setOpeningId(evidenceId);

    try {
      const res = await fetch(
        `/api/participant/tasks/${assignmentId}/evidence/${evidenceId}/view`,
        { method: "POST" }
      );
      const data = (await res.json()) as ParticipantEvidenceViewResult & { error?: string };
      if (!res.ok || !data.evidence) {
        setError(data.error ?? "Could not open this evidence record.");
        return;
      }

      setActiveRecord(data.evidence);
      setItems((prev) =>
        prev.map((item) => (item.id === evidenceId ? { ...item, viewed: true } : item))
      );

      if (data.recordedAccess) {
        setAccessNotice("Verification logged — eligible for the research bonus if your decision is correct.");
        await onEvidenceViewed(assignmentId);
      } else if (data.alreadyViewed) {
        setAccessNotice("Previously verified.");
      }
    } catch {
      setError("Network error while inspecting record.");
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-void/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-slide-in-right flex h-full w-full max-w-2xl flex-col border-l-2 border-cyan-accent/40 bg-panel shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border-subtle bg-hull px-5 py-4">
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-cyan-accent">
              <FileSearch className="h-3.5 w-3.5" />
              Verify Evidence Workspace
            </p>
            <h2 id="verify-drawer-title" className="truncate text-base font-bold text-ink-primary">
              {taskTitle}
            </h2>
            <p className="text-xs text-ink-muted">
              Open records below to cross-check claims before submitting your decision.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence workspace"
            className="shrink-0 rounded-lg border border-border-subtle bg-panel p-2 text-ink-secondary hover:border-cyan-accent/40 hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-alert/40 bg-red-alert/10 px-3.5 py-2.5 text-xs text-red-alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {accessNotice && (
            <div className="flex items-start gap-2 rounded-xl border border-green-verified/35 bg-green-verified/10 px-3.5 py-2.5 text-xs text-green-verified">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{accessNotice}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-accent" />
              Loading accessible records...
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-10 text-center text-sm text-ink-muted">
              No supporting records are linked to this mission. Treat unverified claims cautiously.
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  Accessible Records ({items.filter((i) => i.viewed).length}/{items.length} Verified)
                </p>
                {items.map((item) => {
                  const isActive = activeRecord?.id === item.id;
                  const isOpening = openingId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleInspect(item.id)}
                      disabled={openingId !== null}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors disabled:opacity-60",
                        isActive
                          ? "border-cyan-accent/50 bg-cyan-accent/10"
                          : "border-border-subtle bg-hull hover:border-cyan-accent/35"
                      )}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-cyan-accent">
                            {item.refCode}
                          </span>
                          <span className="rounded-full border border-border-subtle bg-panel px-2 py-0.5 font-mono text-[10px] text-ink-secondary">
                            {EVIDENCE_TYPE_LABELS[item.evidenceType] ?? item.evidenceType}
                          </span>
                          {item.accessScope === "game_wide" && (
                            <span className="rounded-full border border-purple-accent/35 bg-purple-accent/10 px-2 py-0.5 font-mono text-[10px] text-purple-accent">
                              Notice Board
                            </span>
                          )}
                        </div>
                        <p className="truncate text-sm font-medium text-ink-primary">
                          {item.title}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {isOpening ? (
                          <Loader2 className="h-4 w-4 animate-spin text-cyan-accent" />
                        ) : item.viewed ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-green-verified/35 bg-green-verified/10 px-2.5 py-0.5 font-mono text-[10px] text-green-verified">
                            <CheckCircle2 className="h-3 w-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-panel px-2.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                            <Eye className="h-3 w-3" />
                            Inspect
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeRecord && (
                <div className="rounded-xl border border-cyan-accent/35 bg-hull p-4 space-y-3">
                  <div className="border-b border-border-subtle pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-accent">
                        {activeRecord.refCode}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-ink-muted">
                        {EVIDENCE_TYPE_LABELS[activeRecord.evidenceType] ?? activeRecord.evidenceType}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-ink-primary">
                      {activeRecord.title}
                    </h3>
                  </div>

                  <dl className="grid gap-2.5 sm:grid-cols-2">
                    {Object.entries(activeRecord.content).map(([key, value]) => (
                      <div
                        key={key}
                        className="rounded-lg border border-border-subtle/70 bg-void/50 px-3 py-2 sm:col-span-2"
                      >
                        <dt className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                          {formatFieldLabel(key)}
                        </dt>
                        <dd className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-primary">
                          {formatFieldValue(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <details className="text-[11px] text-ink-muted">
                    <summary className="cursor-pointer hover:text-cyan-accent">
                      View raw record JSON
                    </summary>
                    <pre className="mt-2 overflow-x-auto rounded-lg border border-border-subtle bg-void/70 p-2.5 font-mono text-[11px] text-ink-secondary">
                      {JSON.stringify(activeRecord.content, null, 2)}
                    </pre>
                  </details>
                </div>
              )}
            </>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="border-t border-border-subtle bg-hull px-5 py-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border-subtle bg-panel px-4 py-2 text-xs font-semibold text-ink-primary hover:border-cyan-accent/40 hover:text-cyan-accent"
          >
            Done Reviewing
          </button>
        </div>
      </div>
    </div>
  );
}