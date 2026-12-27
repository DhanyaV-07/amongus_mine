"use client";

import { useState } from "react";
import {
  Database,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  EvidenceAccessScope,
  HostEvidenceRecord,
} from "@/lib/services/host-content-service";
import type { EvidenceType } from "@/types/game";
import { cn } from "@/lib/utils/cn";

interface EvidenceTabProps {
  gameId: string;
  isEnded: boolean;
  evidence: HostEvidenceRecord[];
  onSeedStarter: () => Promise<void>;
  onSyncContent: () => Promise<void>;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  seeding: boolean;
}

const EVIDENCE_TYPES: EvidenceType[] = [
  "group_discussion",
  "expense_record",
  "official_notice",
  "account_activity",
  "profile_directory",
  "task_history",
  "event_board",
];

const SCOPE_STYLES: Record<EvidenceAccessScope, string> = {
  task_linked: "border-cyan-accent/35 bg-cyan-accent/10 text-cyan-accent",
  game_wide: "border-green-verified/35 bg-green-verified/10 text-green-verified",
  investigation_only: "border-purple-accent/35 bg-purple-accent/10 text-purple-accent",
};

const DEFAULT_JSON = '{\n  "summary": "Confirmed record details go here."\n}';

export function EvidenceTab({
  gameId,
  isEnded,
  evidence,
  onSeedStarter,
  onSyncContent,
  onError,
  onSuccess,
  seeding,
}: EvidenceTabProps) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [refCode, setRefCode] = useState("");
  const [title, setTitle] = useState("");
  const [evidenceType, setEvidenceType] = useState<EvidenceType>("official_notice");
  const [accessScope, setAccessScope] = useState<EvidenceAccessScope>("task_linked");
  const [contentJson, setContentJson] = useState(DEFAULT_JSON);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setRefCode("");
    setTitle("");
    setEvidenceType("official_notice");
    setAccessScope("task_linked");
    setContentJson(DEFAULT_JSON);
  }

  function startEdit(item: HostEvidenceRecord) {
    setEditingId(item.id);
    setRefCode(item.refCode);
    setTitle(item.title);
    setEvidenceType(item.evidenceType);
    setAccessScope(item.accessScope);
    setContentJson(JSON.stringify(item.content, null, 2));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    let parsedContent: Record<string, unknown>;
    try {
      const parsed = JSON.parse(contentJson) as unknown;
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        onError("Evidence JSON content must be a JSON object ({ ... }).");
        return;
      }
      parsedContent = parsed as Record<string, unknown>;
    } catch {
      onError("Invalid JSON in Evidence Content. Check commas and quotes.");
      return;
    }

    setSaving(true);
    try {
      const url = editingId
        ? `/api/host/games/${gameId}/evidence/${editingId}`
        : `/api/host/games/${gameId}/evidence`;
      const method = editingId ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          refCode: refCode.trim(),
          title: title.trim(),
          evidenceType,
          accessScope,
          content: parsedContent,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Failed to save evidence record.");
        return;
      }

      await onSyncContent();
      onSuccess(editingId ? `Updated evidence ${refCode.toUpperCase()}.` : `Created evidence ${refCode.toUpperCase()}.`);
      resetForm();
    } catch {
      onError("Network error while saving evidence.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(evidenceId: string, code: string) {
    setDeletingId(evidenceId);
    try {
      const response = await fetch(`/api/host/games/${gameId}/evidence/${evidenceId}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Could not delete evidence.");
        return;
      }
      setConfirmDeleteId(null);
      if (editingId === evidenceId) resetForm();
      await onSyncContent();
      onSuccess(`Deleted evidence ${code}.`);
    } catch {
      onError("Network error while deleting evidence.");
    } finally {
      setDeletingId(null);
    }
  }

  const query = search.trim().toLowerCase();
  const filtered = query
    ? evidence.filter(
        (ev) =>
          ev.refCode.toLowerCase().includes(query) ||
          ev.title.toLowerCase().includes(query) ||
          ev.evidenceType.toLowerCase().includes(query)
      )
    : evidence;

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <section className="panel-card p-5 sm:p-6 lg:col-span-2">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            {editingId ? (
              <Pencil className="h-4 w-4 text-purple-accent" />
            ) : (
              <Plus className="h-4 w-4 text-cyan-accent" />
            )}
            {editingId ? "Edit Evidence" : "Add Evidence Record"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-hull px-2.5 py-1 text-xs text-ink-secondary hover:text-ink-primary"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Reference Code
            </label>
            <input
              type="text"
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              disabled={isEnded}
              placeholder="e.g., NOT-040"
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary disabled:opacity-60"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isEnded}
              placeholder="Official Notice NOT-040 — Lab Access"
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm text-ink-primary disabled:opacity-60"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                Type
              </label>
              <select
                value={evidenceType}
                onChange={(e) => setEvidenceType(e.target.value as EvidenceType)}
                disabled={isEnded}
                className="w-full rounded-xl border border-border-subtle bg-hull px-2.5 py-2 text-xs text-ink-primary disabled:opacity-60"
              >
                {EVIDENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                Scope
              </label>
              <select
                value={accessScope}
                onChange={(e) => setAccessScope(e.target.value as EvidenceAccessScope)}
                disabled={isEnded}
                className="w-full rounded-xl border border-border-subtle bg-hull px-2.5 py-2 text-xs text-ink-primary disabled:opacity-60"
              >
                <option value="task_linked">task_linked</option>
                <option value="game_wide">game_wide</option>
                <option value="investigation_only">investigation_only</option>
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs uppercase tracking-wider text-ink-secondary">
                Content (JSON Object)
              </label>
              <button
                type="button"
                onClick={() => {
                  try {
                    const obj = JSON.parse(contentJson) as unknown;
                    setContentJson(JSON.stringify(obj, null, 2));
                  } catch {
                    onError("Cannot format invalid JSON.");
                  }
                }}
                className="text-[11px] text-cyan-accent hover:underline"
              >
                Format JSON
              </button>
            </div>
            <textarea
              rows={7}
              value={contentJson}
              onChange={(e) => setContentJson(e.target.value)}
              disabled={isEnded}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-xs text-ink-primary disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={isEnded || saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-accent px-4 py-2.5 text-sm font-semibold text-void hover:bg-cyan-accent/90 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingId ? "Update Evidence Record" : "Create Evidence Record"}
          </button>
        </form>
      </section>

      <section className="panel-card p-5 sm:p-6 lg:col-span-3">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            <Database className="h-4 w-4 text-cyan-accent" />
            Evidence Bank ({evidence.length})
          </h2>

          <button
            type="button"
            onClick={onSeedStarter}
            disabled={isEnded || seeding}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-accent/45 bg-purple-accent/15 px-3 py-2 text-xs font-semibold text-purple-accent hover:bg-purple-accent/25 disabled:opacity-50"
          >
            {seeding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Seed T01–T12 Starter Bank
          </button>
        </div>

        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by ref code, title, or type..."
            className="w-full rounded-xl border border-border-subtle bg-hull py-2 pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-cyan-accent focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
            No evidence records yet. Click &quot;Seed T01–T12 Starter Bank&quot; above or add one on
            the left.
          </p>
        ) : (
          <div className="space-y-3">
            {filtered.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-border-subtle bg-hull p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-accent">
                        {ev.refCode}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase",
                          SCOPE_STYLES[ev.accessScope]
                        )}
                      >
                        {ev.accessScope}
                      </span>
                      <span className="font-mono text-[10px] text-ink-muted">
                        {ev.evidenceType} · {ev.linkedTaskCount} link(s)
                      </span>
                    </div>
                    <p className="text-sm font-medium text-ink-primary">{ev.title}</p>
                  </div>

                  {!isEnded && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(ev)}
                        aria-label={`Edit ${ev.refCode}`}
                        className="rounded-lg border border-border-subtle bg-panel px-2 py-1.5 text-ink-secondary hover:border-cyan-accent/40 hover:text-cyan-accent"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {confirmDeleteId === ev.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDelete(ev.id, ev.refCode)}
                            disabled={deletingId === ev.id}
                            className="rounded-lg bg-red-alert px-2.5 py-1 text-[11px] font-semibold text-void"
                          >
                            {deletingId === ev.id ? "..." : "Delete"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-border-subtle px-2 py-1 text-[11px] text-ink-secondary"
                          >
                            No
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ev.id)}
                          aria-label={`Delete ${ev.refCode}`}
                          className="rounded-lg border border-border-subtle bg-panel px-2 py-1.5 text-ink-secondary hover:border-red-alert/40 hover:text-red-alert"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <pre className="mt-2.5 overflow-x-auto rounded-lg border border-border-subtle/70 bg-void/60 p-2.5 font-mono text-[11px] leading-relaxed text-ink-secondary">
                  {JSON.stringify(ev.content, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}