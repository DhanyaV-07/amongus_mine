"use client";

import { useState } from "react";
import {
  AlertTriangle,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  HostEvidenceRecord,
  HostTaskRecord,
  TaskLifecycleStatus,
} from "@/lib/services/host-content-service";
import type { TaskAction, TaskCategory } from "@/types/game";
import { cn } from "@/lib/utils/cn";

interface TasksTabProps {
  gameId: string;
  isEnded: boolean;
  tasks: HostTaskRecord[];
  evidence: HostEvidenceRecord[];
  onSeedStarter: () => Promise<void>;
  onSyncContent: () => Promise<void>;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  seeding: boolean;
}

const ALL_ACTIONS: TaskAction[] = [
  "accept",
  "reject",
  "request_clarification",
  "keep_pending",
  "join",
  "decline",
];

const CATEGORY_STYLE: Record<TaskCategory, string> = {
  L1: "border-green-verified/35 bg-green-verified/10 text-green-verified",
  L2: "border-red-alert/35 bg-red-alert/10 text-red-alert",
  L3: "border-amber-warn/35 bg-amber-warn/10 text-amber-warn",
  L4: "border-cyan-accent/35 bg-cyan-accent/10 text-cyan-accent",
};

const STATUS_STYLE: Record<TaskLifecycleStatus, string> = {
  draft: "border-border-subtle bg-panel text-ink-muted",
  active: "border-green-verified/35 bg-green-verified/10 text-green-verified",
  closed: "border-amber-warn/35 bg-amber-warn/10 text-amber-warn",
  invalidated: "border-red-alert/35 bg-red-alert/10 text-red-alert",
};

export function TasksTab({
  gameId,
  isEnded,
  tasks,
  evidence,
  onSeedStarter,
  onSyncContent,
  onError,
  onSuccess,
  seeding,
}: TasksTabProps) {
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [filterRound, setFilterRound] = useState<string>("all");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [templateCode, setTemplateCode] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [senderDisplay, setSenderDisplay] = useState("");
  const [roundNumber, setRoundNumber] = useState("1");
  const [mandatory, setMandatory] = useState(true);
  const [status, setStatus] = useState<TaskLifecycleStatus>("active");
  const [taskCategory, setTaskCategory] = useState<TaskCategory>("L1");
  const [availableActions, setAvailableActions] = useState<TaskAction[]>([
    "accept",
    "reject",
    "request_clarification",
  ]);
  const [expectedAction, setExpectedAction] = useState<TaskAction>("accept");
  const [feedbackExplanation, setFeedbackExplanation] = useState("");
  const [learningNote, setLearningNote] = useState("");
  const [evidencePathHint, setEvidencePathHint] = useState("");
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<string[]>([]);
  const [overrideCorrect, setOverrideCorrect] = useState("");
  const [overrideIncorrect, setOverrideIncorrect] = useState("");

  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setTemplateCode("");
    setTitle("");
    setDescription("");
    setSenderDisplay("");
    setRoundNumber("1");
    setMandatory(true);
    setStatus("active");
    setTaskCategory("L1");
    setAvailableActions(["accept", "reject", "request_clarification"]);
    setExpectedAction("accept");
    setFeedbackExplanation("");
    setLearningNote("");
    setEvidencePathHint("");
    setSelectedEvidenceIds([]);
    setOverrideCorrect("");
    setOverrideIncorrect("");
  }

  function startEdit(task: HostTaskRecord) {
    setEditingId(task.id);
    setTemplateCode(task.templateCode ?? "");
    setTitle(task.title);
    setDescription(task.description);
    setSenderDisplay(task.senderDisplay);
    setRoundNumber(String(task.roundNumber));
    setMandatory(task.mandatory);
    setStatus(task.status);
    setTaskCategory(task.taskCategory);
    setAvailableActions(task.availableActions);
    setExpectedAction(task.expectedAction);
    setFeedbackExplanation(task.feedbackExplanation);
    setLearningNote(task.learningNote);
    setEvidencePathHint(task.evidencePathHint);
    setSelectedEvidenceIds(task.evidenceIds);
    const sc = task.scoringConfiguration as Record<string, unknown>;
    setOverrideCorrect(sc.correct !== undefined ? String(sc.correct) : "");
    setOverrideIncorrect(sc.incorrect !== undefined ? String(sc.incorrect) : "");
  }

  function toggleAction(action: TaskAction) {
    setAvailableActions((prev) => {
      if (prev.includes(action)) {
        if (prev.length <= 2) return prev;
        const next = prev.filter((a) => a !== action);
        if (!next.includes(expectedAction)) {
          setExpectedAction(next[0]);
        }
        return next;
      }
      return [...prev, action];
    });
  }

  function toggleEvidence(evId: string) {
    setSelectedEvidenceIds((prev) =>
      prev.includes(evId) ? prev.filter((id) => id !== evId) : [...prev, evId]
    );
  }

  const hasAccessibleEvidenceSelected = evidence.some(
    (ev) =>
      selectedEvidenceIds.includes(ev.id) &&
      (ev.accessScope === "task_linked" || ev.accessScope === "game_wide")
  );
  const fairnessWarning =
    status === "active" &&
    (taskCategory === "L1" || taskCategory === "L2") &&
    !hasAccessibleEvidenceSelected;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const scoringOverride: Record<string, number> = {};
    if (overrideCorrect.trim() !== "") scoringOverride.correct = Number(overrideCorrect);
    if (overrideIncorrect.trim() !== "") scoringOverride.incorrect = Number(overrideIncorrect);

    const payload: Record<string, unknown> = {
      templateCode: templateCode.trim() || null,
      title: title.trim(),
      description: description.trim(),
      senderDisplay: senderDisplay.trim(),
      roundNumber: Number(roundNumber),
      mandatory,
      status: editingId ? status : status === "draft" ? "draft" : "active",
      taskCategory,
      availableActions,
      expectedAction,
      feedbackExplanation: feedbackExplanation.trim(),
      learningNote: learningNote.trim(),
      evidencePathHint: evidencePathHint.trim(),
      evidenceIds: selectedEvidenceIds,
      scoringOverride,
    };

    setSaving(true);
    try {
      const url = editingId
        ? `/api/host/games/${gameId}/tasks/${editingId}`
        : `/api/host/games/${gameId}/tasks`;
      const method = editingId ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Failed to save task.");
        return;
      }

      await onSyncContent();
      onSuccess(editingId ? `Updated task "${title.trim()}".` : `Created task "${title.trim()}".`);
      resetForm();
    } catch {
      onError("Network error while saving task.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(taskId: string, taskTitle: string) {
    setDeletingId(taskId);
    try {
      const response = await fetch(`/api/host/games/${gameId}/tasks/${taskId}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Could not delete task.");
        return;
      }
      setConfirmDeleteId(null);
      if (editingId === taskId) resetForm();
      await onSyncContent();
      onSuccess(`Deleted task "${taskTitle}".`);
    } catch {
      onError("Network error while deleting task.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleInvalidate(taskId: string, taskTitle: string) {
    setDeletingId(taskId);
    try {
      const response = await fetch(`/api/host/games/${gameId}/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "invalidated" }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Could not invalidate task.");
        return;
      }
      await onSyncContent();
      onSuccess(`Invalidated task "${taskTitle}".`);
    } catch {
      onError("Network error while invalidating task.");
    } finally {
      setDeletingId(null);
    }
  }

  const rounds = Array.from(new Set(tasks.map((t) => t.roundNumber))).sort((a, b) => a - b);
  const filteredTasks = tasks.filter((t) => {
    if (filterCategory !== "all" && t.taskCategory !== filterCategory) return false;
    if (filterRound !== "all" && String(t.roundNumber) !== filterRound) return false;
    return true;
  });

  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <section className="panel-card p-5 sm:p-6 xl:col-span-2">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            {editingId ? (
              <Pencil className="h-4 w-4 text-purple-accent" />
            ) : (
              <Plus className="h-4 w-4 text-cyan-accent" />
            )}
            {editingId ? "Edit Task & Answer Key" : "Create Task & Answer Key"}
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
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11px] uppercase text-ink-secondary">Code</label>
              <input
                type="text"
                value={templateCode}
                onChange={(e) => setTemplateCode(e.target.value)}
                disabled={isEnded}
                placeholder="T13"
                className="w-full rounded-lg border border-border-subtle bg-hull px-2.5 py-2 font-mono text-xs text-ink-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] uppercase text-ink-secondary">Round</label>
              <input
                type="number"
                min={1}
                max={20}
                value={roundNumber}
                onChange={(e) => setRoundNumber(e.target.value)}
                disabled={isEnded}
                className="w-full rounded-lg border border-border-subtle bg-hull px-2.5 py-2 font-mono text-xs text-ink-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] uppercase text-ink-secondary">Category</label>
              <select
                value={taskCategory}
                onChange={(e) => setTaskCategory(e.target.value as TaskCategory)}
                disabled={isEnded}
                className="w-full rounded-lg border border-border-subtle bg-hull px-2 py-2 font-mono text-xs text-ink-primary"
              >
                <option value="L1">L1 (Genuine)</option>
                <option value="L2">L2 (Trap/Fake)</option>
                <option value="L3">L3 (Ambiguous)</option>
                <option value="L4">L4 (Social)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-ink-secondary">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isEnded}
              placeholder="Participant-facing title (no role leak)"
              className="w-full rounded-lg border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-primary"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
              Sender Display Label
            </label>
            <input
              type="text"
              value={senderDisplay}
              onChange={(e) => setSenderDisplay(e.target.value)}
              disabled={isEnded}
              placeholder="e.g., Group 03 Coordinator"
              className="w-full rounded-lg border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-primary"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
              Description (min 10 chars)
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isEnded}
              placeholder="Task prompt shown to assigned players..."
              className="w-full rounded-lg border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-primary"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] uppercase text-ink-secondary">
              Available Actions (min 2)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_ACTIONS.map((action) => {
                const active = availableActions.includes(action);
                return (
                  <button
                    key={action}
                    type="button"
                    disabled={isEnded}
                    onClick={() => toggleAction(action)}
                    className={cn(
                      "rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors",
                      active
                        ? "border-cyan-accent/45 bg-cyan-accent/15 text-cyan-accent"
                        : "border-border-subtle bg-hull text-ink-muted hover:text-ink-primary"
                    )}
                  >
                    {action}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
                Expected Action (Host Key)
              </label>
              <select
                value={expectedAction}
                onChange={(e) => setExpectedAction(e.target.value as TaskAction)}
                disabled={isEnded}
                className="w-full rounded-lg border border-border-subtle bg-hull px-2.5 py-2 font-mono text-xs text-ink-primary"
              >
                {availableActions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] uppercase text-ink-secondary">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskLifecycleStatus)}
                disabled={isEnded}
                className="w-full rounded-lg border border-border-subtle bg-hull px-2.5 py-2 font-mono text-xs text-ink-primary"
              >
                <option value="active">active</option>
                <option value="draft">draft</option>
                {editingId && <option value="closed">closed</option>}
                {editingId && <option value="invalidated">invalidated</option>}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
                Correct +/-
              </label>
              <input
                type="number"
                value={overrideCorrect}
                onChange={(e) => setOverrideCorrect(e.target.value)}
                disabled={isEnded}
                placeholder="default"
                className="w-full rounded-lg border border-border-subtle bg-hull px-2.5 py-1.5 font-mono text-xs text-ink-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
                Wrong +/-
              </label>
              <input
                type="number"
                value={overrideIncorrect}
                onChange={(e) => setOverrideIncorrect(e.target.value)}
                disabled={isEnded}
                placeholder="default"
                className="w-full rounded-lg border border-border-subtle bg-hull px-2.5 py-1.5 font-mono text-xs text-ink-primary"
              />
            </div>
            <label className="mt-4 flex items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={mandatory}
                onChange={(e) => setMandatory(e.target.checked)}
                disabled={isEnded}
                className="h-4 w-4 accent-cyan-400"
              />
              Mandatory
            </label>
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
              Linked Evidence ({selectedEvidenceIds.length})
            </label>
            {evidence.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border-subtle bg-hull px-3 py-2 text-[11px] text-ink-muted">
                Add evidence records (or seed starter bank) first.
              </p>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-border-subtle bg-hull p-2">
                {evidence.map((ev) => (
                  <label
                    key={ev.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[11px] hover:bg-panel-elevated/60"
                  >
                    <input
                      type="checkbox"
                      checked={selectedEvidenceIds.includes(ev.id)}
                      onChange={() => toggleEvidence(ev.id)}
                      disabled={isEnded}
                      className="h-3.5 w-3.5 accent-cyan-400"
                    />
                    <span className="font-mono font-semibold text-cyan-accent">{ev.refCode}</span>
                    <span className="truncate text-ink-secondary">{ev.title}</span>
                    <span className="ml-auto shrink-0 font-mono text-[10px] text-ink-muted">
                      {ev.accessScope}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {fairnessWarning && (
            <div className="flex items-start gap-2 rounded-lg border border-red-alert/40 bg-red-alert/10 px-3 py-2 text-[11px] text-red-alert">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Fairness Gate: active {taskCategory} tasks must link at least one{" "}
                <span className="font-mono">task_linked</span> or{" "}
                <span className="font-mono">game_wide</span> evidence record (or save as draft).
              </span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
              Evidence Path Hint (min 3 chars)
            </label>
            <input
              type="text"
              value={evidencePathHint}
              onChange={(e) => setEvidencePathHint(e.target.value)}
              disabled={isEnded}
              placeholder="Verify -> GD-031, EXP-031"
              className="w-full rounded-lg border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-primary"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
              Feedback Explanation (Host Answer Key, min 8 chars)
            </label>
            <textarea
              rows={2}
              value={feedbackExplanation}
              onChange={(e) => setFeedbackExplanation(e.target.value)}
              disabled={isEnded}
              placeholder="Shown to the player after grading..."
              className="w-full rounded-lg border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-primary"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-ink-secondary">
              Learning Note (min 8 chars)
            </label>
            <input
              type="text"
              value={learningNote}
              onChange={(e) => setLearningNote(e.target.value)}
              disabled={isEnded}
              placeholder="Takeaway principle after round close..."
              className="w-full rounded-lg border border-border-subtle bg-hull px-3 py-2 text-xs text-ink-primary"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isEnded || saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-accent px-4 py-2.5 text-sm font-semibold text-void hover:bg-cyan-accent/90 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingId ? "Update Task" : "Create Task"}
          </button>
        </form>
      </section>

      <section className="panel-card p-5 sm:p-6 xl:col-span-3">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            <FileText className="h-4 w-4 text-cyan-accent" />
            Task Pool ({tasks.length})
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

        <div className="mb-4 flex flex-wrap gap-2">
          <select
            aria-label="Filter tasks by category"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="rounded-lg border border-border-subtle bg-hull px-3 py-1.5 font-mono text-xs text-ink-primary"
          >
            <option value="all">All Categories</option>
            <option value="L1">L1</option>
            <option value="L2">L2</option>
            <option value="L3">L3</option>
            <option value="L4">L4</option>
          </select>

          <select
            aria-label="Filter tasks by round"
            value={filterRound}
            onChange={(e) => setFilterRound(e.target.value)}
            className="rounded-lg border border-border-subtle bg-hull px-3 py-1.5 font-mono text-xs text-ink-primary"
          >
            <option value="all">All Rounds</option>
            {rounds.map((r) => (
              <option key={r} value={String(r)}>
                Round {r}
              </option>
            ))}
          </select>
        </div>

        {filteredTasks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
            No tasks match your filter. Click &quot;Seed T01–T12 Starter Bank&quot; to load all 12
            rulebook scenarios across Rounds 1–3.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredTasks.map((task) => (
              <div key={task.id} className="rounded-xl border border-border-subtle bg-hull p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {task.templateCode && (
                        <span className="font-mono text-xs font-bold text-ink-primary">
                          {task.templateCode}
                        </span>
                      )}
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold",
                          CATEGORY_STYLE[task.taskCategory]
                        )}
                      >
                        {task.taskCategory}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase",
                          STATUS_STYLE[task.status]
                        )}
                      >
                        {task.status}
                      </span>
                      <span className="font-mono text-[10px] text-ink-muted">
                        R{task.roundNumber} · {task.assignmentCount} assigned
                      </span>
                    </div>
                    <p className="text-sm font-medium text-ink-primary">{task.title}</p>
                    <p className="text-xs leading-relaxed text-ink-secondary">{task.description}</p>
                  </div>

                  {!isEnded && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(task)}
                        aria-label={`Edit ${task.title}`}
                        className="rounded-lg border border-border-subtle bg-panel px-2 py-1.5 text-ink-secondary hover:border-cyan-accent/40 hover:text-cyan-accent"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      {task.assignmentCount > 0 ? (
                        task.status !== "invalidated" && (
                          <button
                            type="button"
                            onClick={() => void handleInvalidate(task.id, task.title)}
                            disabled={deletingId === task.id}
                            className="rounded-lg border border-amber-warn/35 bg-amber-warn/10 px-2.5 py-1 text-[11px] font-medium text-amber-warn"
                          >
                            Invalidate
                          </button>
                        )
                      ) : confirmDeleteId === task.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDelete(task.id, task.title)}
                            disabled={deletingId === task.id}
                            className="rounded-lg bg-red-alert px-2.5 py-1 text-[11px] font-semibold text-void"
                          >
                            {deletingId === task.id ? "..." : "Delete"}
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
                          onClick={() => setConfirmDeleteId(task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="rounded-lg border border-border-subtle bg-panel px-2 py-1.5 text-ink-secondary hover:border-red-alert/40 hover:text-red-alert"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border-subtle/70 pt-2.5 text-[11px]">
                  <span className="text-ink-muted">
                    Key:{" "}
                    <span className="font-mono font-semibold text-green-verified">
                      {task.expectedAction}
                    </span>
                  </span>
                  <span className="text-ink-muted">
                    Evidence:{" "}
                    <span className="font-mono text-cyan-accent">
                      {task.evidenceRefCodes.length > 0
                        ? task.evidenceRefCodes.join(", ")
                        : "None"}
                    </span>
                  </span>
                  <span className="text-ink-muted">
                    Sender: <span className="text-ink-secondary">{task.senderDisplay}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}