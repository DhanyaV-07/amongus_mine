"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileText,
  LayoutDashboard,
  Loader2,
  Plus,
  ScrollText,
  Settings,
  Users,
  X,
} from "lucide-react";
import type { HostGameDetail, HostGameSummary } from "@/lib/services/host-service";
import type {
  GameReadinessReport,
  GameSettingsDetail,
} from "@/lib/services/host-settings-service";
import type { AuditLogEntry } from "@/lib/services/host-controls-service";
import type {
  HostEvidenceRecord,
  HostTaskRecord,
  SeedStarterResult,
} from "@/lib/services/host-content-service";
import type { AssignRoundTasksResult } from "@/lib/services/task-engine-service";
import { OverviewControlsTab } from "@/components/host/overview-controls-tab";
import { PlayersRolesTab } from "@/components/host/players-roles-tab";
import { SettingsTab } from "@/components/host/settings-tab";
import { EvidenceTab } from "@/components/host/evidence-tab";
import { TasksTab } from "@/components/host/tasks-tab";
import { HostDebriefPanel } from "@/components/host/debrief-panel";
import { AuditLogsTab } from "@/components/host/audit-logs-tab";
import { cn } from "@/lib/utils/cn";

type HostTab = "overview" | "players" | "settings" | "evidence" | "tasks" | "logs" | "debrief";

export interface InitialHostBundle {
  detail: HostGameDetail;
  settings: GameSettingsDetail;
  readiness: GameReadinessReport;
  evidence: HostEvidenceRecord[];
  tasks: HostTaskRecord[];
  logs: AuditLogEntry[];
}

interface HostDashboardClientProps {
  initialGames: HostGameSummary[];
  initialBundle: InitialHostBundle | null;
}

const TABS: { id: HostTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "players", label: "Players & Roles", icon: Users },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "evidence", label: "Evidence", icon: Database },
  { id: "tasks", label: "Tasks", icon: FileText },
  { id: "logs", label: "Audit Logs", icon: ScrollText },
  { id: "debrief", label: "Debrief", icon: FileText },
];

export function HostDashboardClient({
  initialGames,
  initialBundle,
}: HostDashboardClientProps) {
  const [games, setGames] = useState<HostGameSummary[]>(initialGames);
  const [bundle, setBundle] = useState<InitialHostBundle | null>(initialBundle);
  const [activeTab, setActiveTab] = useState<HostTab>("overview");

  const [showCreate, setShowCreate] = useState(initialGames.length === 0);
  const [newGameName, setNewGameName] = useState("SCAMMER AMONG US?!");
  const [newStartingBalance, setNewStartingBalance] = useState("1000");
  const [newScammers, setNewScammers] = useState("3");
  const [newSecurity, setNewSecurity] = useState("3");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function clearAlerts() {
    setError(null);
    setSuccess(null);
  }

  async function loadGameBundle(gameId: string) {
    const [gamesRes, detailRes, settingsRes, evidenceRes, tasksRes, logsRes] = await Promise.all([
      fetch("/api/host/games"),
      fetch(`/api/host/games/${gameId}/players`),
      fetch(`/api/host/games/${gameId}/settings`),
      fetch(`/api/host/games/${gameId}/evidence`),
      fetch(`/api/host/games/${gameId}/tasks`),
      fetch(`/api/host/games/${gameId}/audit-logs?limit=100`),
    ]);

    const [gamesData, detailData, settingsData, evidenceData, tasksData, logsData] =
      (await Promise.all([
        gamesRes.json(),
        detailRes.json(),
        settingsRes.json(),
        evidenceRes.json(),
        tasksRes.json(),
        logsRes.json(),
      ])) as [
        { games?: HostGameSummary[]; error?: string },
        HostGameDetail & { error?: string },
        { settings?: GameSettingsDetail; readiness?: GameReadinessReport; error?: string },
        { evidence?: HostEvidenceRecord[]; error?: string },
        { tasks?: HostTaskRecord[]; error?: string },
        { logs?: AuditLogEntry[]; error?: string },
      ];

    if (!detailRes.ok || !settingsRes.ok || !evidenceRes.ok || !tasksRes.ok || !logsRes.ok) {
      setError(
        detailData.error ??
          settingsData.error ??
          evidenceData.error ??
          tasksData.error ??
          logsData.error ??
          "Failed to sync selected game state."
      );
      return;
    }

    if (gamesRes.ok && gamesData.games) {
      setGames(gamesData.games);
    }

    setBundle({
      detail: { game: detailData.game, players: detailData.players },
      settings: settingsData.settings!,
      readiness: settingsData.readiness!,
      evidence: evidenceData.evidence ?? [],
      tasks: tasksData.tasks ?? [],
      logs: logsData.logs ?? [],
    });
  }

  async function handleSelectGame(gameId: string) {
    clearAlerts();
    setBusyAction("load");
    try {
      await loadGameBundle(gameId);
    } catch {
      setError("Network error while switching game.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRefreshActive() {
    if (!bundle) return;
    clearAlerts();
    setBusyAction("refresh");
    try {
      await loadGameBundle(bundle.detail.game.id);
    } catch {
      setError("Network error while syncing game state.");
    } finally {
      setBusyAction(null);
    }
  }

  async function refreshOperationalState(gameId: string) {
    const [detailRes, settingsRes, logsRes] = await Promise.all([
      fetch(`/api/host/games/${gameId}/players`),
      fetch(`/api/host/games/${gameId}/settings`),
      fetch(`/api/host/games/${gameId}/audit-logs?limit=100`),
    ]);

    const [detailData, settingsData, logsData] = (await Promise.all([
      detailRes.json(),
      settingsRes.json(),
      logsRes.json(),
    ])) as [
      HostGameDetail & { error?: string },
      { settings?: GameSettingsDetail; readiness?: GameReadinessReport; error?: string },
      { logs?: AuditLogEntry[]; error?: string },
    ];

    if (!detailRes.ok || !settingsRes.ok || !logsRes.ok) {
      await loadGameBundle(gameId);
      return;
    }

    setBundle((prev) => {
      if (!prev || prev.detail.game.id !== gameId) return prev;
      return {
        ...prev,
        detail: detailData,
        settings: settingsData.settings ?? prev.settings,
        readiness: settingsData.readiness ?? prev.readiness,
        logs: logsData.logs ?? prev.logs,
      };
    });
    setGames((prev) =>
      prev.map((g) => (g.id === detailData.game.id ? detailData.game : g))
    );
  }

  async function handleCreateGame(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clearAlerts();
    setBusyAction("create");
    try {
      const response = await fetch("/api/host/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameName: newGameName.trim(),
          startingBalance: Number(newStartingBalance),
          initialScammerCount: Number(newScammers),
          securityManagerCount: Number(newSecurity),
        }),
      });
      const data = (await response.json()) as { game?: HostGameSummary; error?: string };
      if (!response.ok || !data.game) {
        setError(data.error ?? "Could not create lobby game.");
        return;
      }

      await loadGameBundle(data.game.id);
      setShowCreate(false);
      setActiveTab("overview");
      setSuccess(`Lobby "${data.game.gameName}" created.`);
    } catch {
      setError("Network error while creating lobby game.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runLifecycleAction(
    action: "start" | "pause" | "resume" | "end",
    body?: Record<string, unknown>,
    successMsg?: string
  ) {
    if (!bundle) return;
    clearAlerts();
    setBusyAction(action);
    try {
      const response = await fetch(`/api/host/games/${bundle.detail.game.id}/${action}`, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? `Failed to ${action} game.`);
        return;
      }
      await refreshOperationalState(bundle.detail.game.id);
      setSuccess(successMsg ?? `Game ${action} action completed.`);
    } catch {
      setError(`Network error during ${action} action.`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDispatchTasks(input: { roundNumber?: number; tasksPerPlayer?: number }) {
    if (!bundle) return;
    clearAlerts();
    setBusyAction("assign");
    try {
      const response = await fetch(`/api/host/games/${bundle.detail.game.id}/tasks/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await response.json()) as AssignRoundTasksResult & { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Failed to dispatch round tasks.");
        return;
      }
      await refreshOperationalState(bundle.detail.game.id);
      setSuccess(
        `Round ${data.roundNumber} dispatched: +${data.createdAssignmentsCount} new assignment(s) across ${data.activePlayersCount} player(s) (${data.alreadyAssignedCount} already assigned).`
      );
    } catch {
      setError("Network error while dispatching tasks.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSweep() {
    if (!bundle) return;
    clearAlerts();
    setBusyAction("sweep");
    try {
      const response = await fetch(`/api/host/games/${bundle.detail.game.id}/sweep`, {
        method: "POST",
      });
      const data = (await response.json()) as {
        sweep?: { ignoredAssignmentsCount: number; expiredInvestigationsCount: number };
        error?: string;
      };
      if (!response.ok || !data.sweep) {
        setError(data.error ?? "Sweep failed.");
        return;
      }
      await refreshOperationalState(bundle.detail.game.id);
      setSuccess(
        `Sweep complete: ${data.sweep.ignoredAssignmentsCount} task(s) ignored, ${data.sweep.expiredInvestigationsCount} investigation(s) expired.`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAdvanceRound(opts?: {
    enterFinalRound?: boolean;
    finalizeGame?: boolean;
  }): Promise<boolean> {
    if (!bundle) return false;
    clearAlerts();
    setBusyAction("advance");
    try {
      const response = await fetch(`/api/host/games/${bundle.detail.game.id}/rounds/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts ?? {}),
      });
      const data = (await response.json()) as {
        result?: { newStatus: string; newRound: number; survivalBonusAwardedPlayers: number };
        error?: string;
      };
      if (!response.ok || !data.result) {
        setError(data.error ?? "Could not advance round.");
        return false;
      }
      await refreshOperationalState(bundle.detail.game.id);
      setSuccess(
        `Transitioned to ${data.result.newStatus.replaceAll("_", " ")} (Round ${data.result.newRound}); survival bonus awarded to ${data.result.survivalBonusAwardedPlayers} active operative(s).`
      );
      if (data.result.newStatus === "ended") setActiveTab("debrief");
      return true;
    } catch {
      setError("Network error while advancing round.");
      return false;
    } finally {
      setBusyAction(null);
    }
  }
  async function handleSeedStarter() {
    if (!bundle) return;
    clearAlerts();
    setSeeding(true);
    try {
      const response = await fetch(`/api/host/games/${bundle.detail.game.id}/tasks/seed`, {
        method: "POST",
      });
      const data = (await response.json()) as SeedStarterResult & { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Failed to seed starter bank.");
        return;
      }
      await loadGameBundle(bundle.detail.game.id);
      setSuccess(
        `Starter bank synced: +${data.createdEvidenceCount} evidence (${data.skippedEvidenceCount} skipped), +${data.createdTaskCount} tasks (${data.skippedTaskCount} skipped).`
      );
    } catch {
      setError("Network error while seeding starter bank.");
    } finally {
      setSeeding(false);
    }
  }

  const isEnded =
    bundle?.settings.status === "ended" || bundle?.settings.status === "ended_early";

  return (
    <div className="space-y-6">
      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-alert/40 bg-red-alert/10 px-4 py-3 text-sm text-red-alert"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="shrink-0 opacity-80 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-green-verified/40 bg-green-verified/10 px-4 py-3 text-sm text-green-verified"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccess(null)}
            aria-label="Dismiss message"
            className="shrink-0 opacity-80 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Game Selector Bar */}
      <section className="panel-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="active-game-select"
              className="font-mono text-xs uppercase tracking-wider text-ink-muted"
            >
              Session
            </label>
            {games.length === 0 ? (
              <span className="text-sm text-ink-secondary">No sessions yet</span>
            ) : (
              <select
                id="active-game-select"
                value={bundle?.detail.game.id ?? games[0].id}
                onChange={(e) => void handleSelectGame(e.target.value)}
                disabled={busyAction === "load"}
                className="min-w-[240px] rounded-xl border border-border-subtle bg-hull px-3.5 py-2 text-sm text-ink-primary focus:border-cyan-accent focus:outline-none disabled:opacity-60"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.gameName} — {g.status.replaceAll("_", " ").toUpperCase()} ({g.playerCount}{" "}
                    players)
                  </option>
                ))}
              </select>
            )}
            {busyAction === "load" && <Loader2 className="h-4 w-4 animate-spin text-cyan-accent" />}
          </div>

          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-accent px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-purple-accent/90"
          >
            {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showCreate ? "Close New Lobby" : "New Lobby Game"}
          </button>
        </div>

        {showCreate && (
          <form
            onSubmit={handleCreateGame}
            className="mt-4 grid gap-3 border-t border-border-subtle pt-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                Game Name
              </label>
              <input
                type="text"
                value={newGameName}
                onChange={(e) => setNewGameName(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm text-ink-primary"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                Start Credits
              </label>
              <input
                type="number"
                min={0}
                value={newStartingBalance}
                onChange={(e) => setNewStartingBalance(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                  Impostors
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={newScammers}
                  onChange={(e) => setNewScammers(e.target.value)}
                  className="w-full rounded-xl border border-border-subtle bg-hull px-2.5 py-2 font-mono text-sm text-ink-primary"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                  Security
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={newSecurity}
                  onChange={(e) => setNewSecurity(e.target.value)}
                  className="w-full rounded-xl border border-border-subtle bg-hull px-2.5 py-2 font-mono text-sm text-ink-primary"
                  required
                />
              </div>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busyAction === "create"}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-accent px-4 py-2 text-sm font-semibold text-void hover:bg-cyan-accent/90 disabled:opacity-60"
              >
                {busyAction === "create" && <Loader2 className="h-4 w-4 animate-spin" />}
                Create
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Main Tabbed Workspace */}
      {bundle && (
        <>
          <nav
            aria-label="Host dashboard sections"
            className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border-subtle bg-panel p-1.5"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                    isActive
                      ? "border-cyan-accent/40 bg-cyan-accent/15 text-cyan-accent"
                      : "border-transparent text-ink-secondary hover:bg-hull hover:text-ink-primary"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {activeTab === "overview" && (
            <OverviewControlsTab
              settings={bundle.settings}
              readiness={bundle.readiness}
              busyAction={busyAction}
              onStart={() =>
                runLifecycleAction(
                  "start",
                  undefined,
                  "Simulation launched! Round 1 timers are live."
                )
              }
              onPause={() =>
                runLifecycleAction(
                  "pause",
                  undefined,
                  "Simulation paused. All active timers frozen."
                )
              }
              onResume={() =>
                runLifecycleAction(
                  "resume",
                  undefined,
                  "Simulation resumed from remaining time."
                )
              }
              onEndEarly={(reason) =>
                runLifecycleAction(
                  "end",
                  { confirm: true, reason },
                  "Simulation ended early. Balances and audit logs preserved."
                )
              }
              onDispatchTasks={handleDispatchTasks}
              onSweep={handleSweep}
              onAdvanceRound={handleAdvanceRound}
              onRefresh={handleRefreshActive}
              onNavigateTab={(tab) => setActiveTab(tab as HostTab)}
            />
          )}

          {activeTab === "players" && (
            <PlayersRolesTab
              key={`${bundle.detail.game.id}:${bundle.settings.updatedAt}`}
              detail={bundle.detail}
              onSyncGame={() => loadGameBundle(bundle.detail.game.id)}
              onError={(msg) => {
                setSuccess(null);
                setError(msg);
              }}
              onSuccess={(msg) => {
                setError(null);
                setSuccess(msg);
              }}
            />
          )}

          {activeTab === "settings" && (
            <SettingsTab
              key={`${bundle.settings.gameId}:${bundle.settings.updatedAt}`}
              settings={bundle.settings}
              playerCount={bundle.detail.players.length}
              onSyncGame={() => loadGameBundle(bundle.detail.game.id)}
              onError={(msg) => {
                setSuccess(null);
                setError(msg);
              }}
              onSuccess={(msg) => {
                setError(null);
                setSuccess(msg);
              }}
            />
          )}

          {activeTab === "evidence" && (
            <EvidenceTab
              gameId={bundle.detail.game.id}
              isEnded={Boolean(isEnded)}
              evidence={bundle.evidence}
              seeding={seeding}
              onSeedStarter={handleSeedStarter}
              onSyncContent={() => loadGameBundle(bundle.detail.game.id)}
              onError={(msg) => {
                setSuccess(null);
                setError(msg);
              }}
              onSuccess={(msg) => {
                setError(null);
                setSuccess(msg);
              }}
            />
          )}

          {activeTab === "tasks" && (
            <TasksTab
              gameId={bundle.detail.game.id}
              isEnded={Boolean(isEnded)}
              tasks={bundle.tasks}
              evidence={bundle.evidence}
              seeding={seeding}
              onSeedStarter={handleSeedStarter}
              onSyncContent={() => loadGameBundle(bundle.detail.game.id)}
              onError={(msg) => {
                setSuccess(null);
                setError(msg);
              }}
              onSuccess={(msg) => {
                setError(null);
                setSuccess(msg);
              }}
            />
          )}

          {activeTab === "logs" && (
            <AuditLogsTab
              gameId={bundle.detail.game.id}
              logs={bundle.logs}
              onLogsUpdated={(nextLogs) =>
                setBundle((prev) => (prev ? { ...prev, logs: nextLogs } : prev))
              }
              onError={(msg) => {
                setSuccess(null);
                setError(msg);
              }}
            />
          )}
          {activeTab === "debrief" && (
            <HostDebriefPanel gameId={bundle.detail.game.id} />
          )}
        </>
      )}
    </div>
  );
}
