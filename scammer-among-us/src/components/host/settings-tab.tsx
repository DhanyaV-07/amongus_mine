"use client";

import { useState } from "react";
import { Loader2, Lock, Save, Settings } from "lucide-react";
import type {
  EarlyEndPolicy,
  GameSettingsDetail,
} from "@/lib/services/host-settings-service";
import type {
  PlayerRole,
  ScoringConfiguration,
  TaskCategory,
  TaskDistributionConfiguration,
} from "@/types/game";

interface SettingsTabProps {
  settings: GameSettingsDetail;
  playerCount: number;
  onSyncGame: () => Promise<void>;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

const SCORING_FIELDS: { key: keyof ScoringConfiguration; label: string }[] = [
  { key: "l1_correct", label: "L1 Correct" },
  { key: "l2_correct", label: "L2 Correct" },
  { key: "l3_correct", label: "L3 Correct" },
  { key: "l4_join", label: "L4 Join / Accept" },
  { key: "l4_decline", label: "L4 Decline" },
  { key: "incorrect_decision", label: "Wrong Decision" },
  { key: "ignored_mandatory", label: "Ignored Mandatory" },
  { key: "research_bonus", label: "Verify Research Bonus" },
  { key: "report_substantiated", label: "Report Substantiated" },
  { key: "report_dismissed", label: "Report Dismissed" },
  { key: "manager_confirm_scammer", label: "Officer Confirm Impostor" },
  { key: "manager_dismiss_false", label: "Officer Dismiss False" },
  { key: "manager_wrong_restrict", label: "Officer Wrong Restrict" },
  { key: "manager_wrong_dismiss", label: "Officer Wrong Dismiss" },
  { key: "manager_expired_case", label: "Officer Expired Case" },
  { key: "scammer_private_objective", label: "Impostor Private Obj" },
  { key: "scammer_trust_task", label: "Impostor Trust Task" },
  { key: "scammer_influence_objective", label: "Impostor Influence Obj" },
  { key: "scammer_round_mission", label: "Impostor Round Mission" },
  { key: "scammer_survive_round", label: "Impostor Survive Round" },
  { key: "bribe_integrity_multiplier", label: "Bribe Penalty Multiplier" },
];

const ROLES: { key: PlayerRole; label: string }[] = [
  { key: "crew_member", label: "Crew Member" },
  { key: "scammer", label: "Impostor" },
  { key: "security_manager", label: "Security Officer" },
];

const CATEGORIES: TaskCategory[] = ["L1", "L2", "L3", "L4"];

function secondsHint(raw: string): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return "";
  const mins = Math.round((n / 60) * 10) / 10;
  return `${mins} min`;
}

export function SettingsTab({
  settings,
  playerCount,
  onSyncGame,
  onError,
  onSuccess,
}: SettingsTabProps) {
  const isLobby = settings.status === "lobby";
  const [saving, setSaving] = useState(false);

  const [gameName, setGameName] = useState(settings.gameName);
  const [totalDurationSeconds, setTotalDurationSeconds] = useState(
    String(settings.totalDurationSeconds)
  );
  const [roundDurationSeconds, setRoundDurationSeconds] = useState(
    String(settings.roundDurationSeconds)
  );
  const [finalRoundDurationSeconds, setFinalRoundDurationSeconds] = useState(
    String(settings.finalRoundDurationSeconds)
  );
  const [investigationDurationSeconds, setInvestigationDurationSeconds] = useState(
    String(settings.investigationDurationSeconds)
  );
  const [startingBalance, setStartingBalance] = useState(String(settings.startingBalance));
  const [initialScammerCount, setInitialScammerCount] = useState(
    String(settings.initialScammerCount)
  );
  const [securityManagerCount, setSecurityManagerCount] = useState(
    String(settings.securityManagerCount)
  );
  const [maxMissionCreditsPerRound, setMaxMissionCreditsPerRound] = useState(
    String(settings.maxMissionCreditsPerRound)
  );
  const [conversionTargetRoundingStep, setConversionTargetRoundingStep] = useState(
    String(settings.conversionTargetRoundingStep)
  );
  const [allowBribeDebt, setAllowBribeDebt] = useState(settings.allowBribeDebt);
  const [earlyEndPolicy, setEarlyEndPolicy] = useState<EarlyEndPolicy>(settings.earlyEndPolicy);

  const [bribeLow, setBribeLow] = useState(String(settings.bribeTiers.low));
  const [bribeMedium, setBribeMedium] = useState(String(settings.bribeTiers.medium));
  const [bribeHigh, setBribeHigh] = useState(String(settings.bribeTiers.high));

  const [crewTarget, setCrewTarget] = useState(String(settings.targetConfiguration.crew_member));
  const [scammerTarget, setScammerTarget] = useState(String(settings.targetConfiguration.scammer));
  const [securityTarget, setSecurityTarget] = useState(
    String(settings.targetConfiguration.security_manager)
  );

  const [scoring, setScoring] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    SCORING_FIELDS.forEach(({ key }) => {
      map[key] = String(settings.scoringConfiguration[key] ?? 0);
    });
    return map;
  });

  const [distribution, setDistribution] = useState<TaskDistributionConfiguration>(
    settings.taskDistributionConfiguration
  );

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isLobby) return;

    const low = Number(bribeLow);
    const med = Number(bribeMedium);
    const high = Number(bribeHigh);
    if (!(low <= med && med <= high)) {
      onError("Bribe tiers must satisfy low <= medium <= high.");
      return;
    }

    for (const r of ROLES) {
      const bucket = distribution[r.key];
      if (bucket.L1 + bucket.L2 + bucket.L3 + bucket.L4 <= 0) {
        onError(`${r.label} task distribution weights must sum to more than 0.`);
        return;
      }
    }

    const scoringPayload: Record<string, number> = {};
    SCORING_FIELDS.forEach(({ key }) => {
      scoringPayload[key] = Number(scoring[key] ?? 0);
    });

    const payload: Record<string, unknown> = {
      gameName: gameName.trim(),
      totalDurationSeconds: Number(totalDurationSeconds),
      roundDurationSeconds: Number(roundDurationSeconds),
      finalRoundDurationSeconds: Number(finalRoundDurationSeconds),
      investigationDurationSeconds: Number(investigationDurationSeconds),
      initialScammerCount: Number(initialScammerCount),
      securityManagerCount: Number(securityManagerCount),
      maxMissionCreditsPerRound: Number(maxMissionCreditsPerRound),
      conversionTargetRoundingStep: Number(conversionTargetRoundingStep),
      allowBribeDebt,
      earlyEndPolicy,
      bribeTiers: { low, medium: med, high },
      targetConfiguration: {
        crew_member: Number(crewTarget),
        scammer: Number(scammerTarget),
        security_manager: Number(securityTarget),
      },
      scoringConfiguration: scoringPayload,
      taskDistributionConfiguration: distribution,
    };

    if (playerCount === 0) {
      payload.startingBalance = Number(startingBalance);
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/host/games/${settings.gameId}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Failed to save settings.");
        return;
      }
      await onSyncGame();
      onSuccess("Game settings saved and readiness checklist updated.");
    } catch {
      onError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {!isLobby && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-warn/35 bg-amber-warn/10 px-4 py-3 text-sm text-amber-warn">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Settings are locked because this game has left Lobby status.</span>
        </div>
      )}

      {/* Core & Timers */}
      <section className="panel-card p-5 sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-ink-primary">
          <Settings className="h-4 w-4 text-cyan-accent" />
          Core Timers &amp; Economy
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Game Name
            </label>
            <input
              type="text"
              value={gameName}
              onChange={(e) => setGameName(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-sm text-ink-primary focus:border-cyan-accent focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Total Duration (sec) — {secondsHint(totalDurationSeconds)}
            </label>
            <input
              type="number"
              min={300}
              max={18000}
              value={totalDurationSeconds}
              onChange={(e) => setTotalDurationSeconds(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Round Duration (sec) — {secondsHint(roundDurationSeconds)}
            </label>
            <input
              type="number"
              min={60}
              max={3600}
              value={roundDurationSeconds}
              onChange={(e) => setRoundDurationSeconds(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Final Round (sec) — {secondsHint(finalRoundDurationSeconds)}
            </label>
            <input
              type="number"
              min={60}
              max={1800}
              value={finalRoundDurationSeconds}
              onChange={(e) => setFinalRoundDurationSeconds(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Investigation Timer (sec)
            </label>
            <input
              type="number"
              min={30}
              max={900}
              value={investigationDurationSeconds}
              onChange={(e) => setInvestigationDurationSeconds(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Starting Balance {playerCount > 0 && "(Locked: roster enrolled)"}
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              value={startingBalance}
              onChange={(e) => setStartingBalance(e.target.value)}
              disabled={!isLobby || playerCount > 0}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Early-End Policy
            </label>
            <select
              value={earlyEndPolicy}
              onChange={(e) => setEarlyEndPolicy(e.target.value as EarlyEndPolicy)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm text-ink-primary disabled:opacity-60"
            >
              <option value="close_pending_unresolved">Close pending unresolved</option>
              <option value="grace_period">Allow grace period</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Configured Impostors
            </label>
            <input
              type="number"
              min={1}
              max={25}
              value={initialScammerCount}
              onChange={(e) => setInitialScammerCount(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Configured Security Officers
            </label>
            <input
              type="number"
              min={1}
              max={25}
              value={securityManagerCount}
              onChange={(e) => setSecurityManagerCount(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Max Mission Credits / Round
            </label>
            <input
              type="number"
              min={0}
              max={5000}
              value={maxMissionCreditsPerRound}
              onChange={(e) => setMaxMissionCreditsPerRound(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
              Conversion Target Rounding Step
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={conversionTargetRoundingStep}
              onChange={(e) => setConversionTargetRoundingStep(e.target.value)}
              disabled={!isLobby}
              className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm font-mono text-ink-primary disabled:opacity-60"
            />
          </div>

          <label className="flex items-center gap-2.5 self-end rounded-xl border border-border-subtle bg-hull px-3.5 py-2.5 text-sm text-ink-secondary">
            <input
              type="checkbox"
              checked={allowBribeDebt}
              onChange={(e) => setAllowBribeDebt(e.target.checked)}
              disabled={!isLobby}
              className="h-4 w-4 accent-cyan-400"
            />
            Allow Bribe Debt
          </label>
        </div>
      </section>

      {/* Targets & Bribe Tiers */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel-card p-5 sm:p-6">
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-cyan-accent">
            Personal Target Balances
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Crew Member</label>
              <input
                type="number"
                min={100}
                value={crewTarget}
                onChange={(e) => setCrewTarget(e.target.value)}
                disabled={!isLobby}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Impostor</label>
              <input
                type="number"
                min={100}
                value={scammerTarget}
                onChange={(e) => setScammerTarget(e.target.value)}
                disabled={!isLobby}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Security Officer</label>
              <input
                type="number"
                min={100}
                value={securityTarget}
                onChange={(e) => setSecurityTarget(e.target.value)}
                disabled={!isLobby}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary disabled:opacity-60"
              />
            </div>
          </div>
        </section>

        <section className="panel-card p-5 sm:p-6">
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-purple-accent">
            Fictional Bribe Tiers
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Low Tier</label>
              <input
                type="number"
                min={1}
                value={bribeLow}
                onChange={(e) => setBribeLow(e.target.value)}
                disabled={!isLobby}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Medium Tier</label>
              <input
                type="number"
                min={1}
                value={bribeMedium}
                onChange={(e) => setBribeMedium(e.target.value)}
                disabled={!isLobby}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">High Tier</label>
              <input
                type="number"
                min={1}
                value={bribeHigh}
                onChange={(e) => setBribeHigh(e.target.value)}
                disabled={!isLobby}
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-sm text-ink-primary disabled:opacity-60"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Task Distribution Weights */}
      <section className="panel-card p-5 sm:p-6">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-ink-primary">
          Task Distribution Weights by Role
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-xs">
            <thead className="border-b border-border-subtle font-mono uppercase text-ink-muted">
              <tr>
                <th className="py-2 pr-4">Role</th>
                {CATEGORIES.map((cat) => (
                  <th key={cat} className="py-2 pr-4">
                    {cat}
                  </th>
                ))}
                <th className="py-2">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/50">
              {ROLES.map((r) => {
                const b = distribution[r.key];
                const total = b.L1 + b.L2 + b.L3 + b.L4;
                return (
                  <tr key={r.key}>
                    <td className="py-2.5 pr-4 font-medium text-ink-primary">{r.label}</td>
                    {CATEGORIES.map((cat) => (
                      <td key={cat} className="py-2.5 pr-4">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={b[cat]}
                          disabled={!isLobby}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setDistribution((prev) => ({
                              ...prev,
                              [r.key]: { ...prev[r.key], [cat]: val },
                            }));
                          }}
                          className="w-20 rounded-lg border border-border-subtle bg-hull px-2.5 py-1.5 font-mono text-xs text-ink-primary disabled:opacity-60"
                        />
                      </td>
                    ))}
                    <td className="py-2.5 font-mono text-cyan-accent">{total}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Scoring Weights */}
      <section className="panel-card p-5 sm:p-6">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-ink-primary">
          Scoring &amp; Penalty Weights
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SCORING_FIELDS.map(({ key, label }) => (
            <div key={key}>
              <label className="mb-1 block text-xs text-ink-secondary">{label}</label>
              <input
                type="number"
                value={scoring[key] ?? "0"}
                disabled={!isLobby}
                onChange={(e) =>
                  setScoring((prev) => ({
                    ...prev,
                    [key]: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-xs text-ink-primary disabled:opacity-60"
              />
            </div>
          ))}
        </div>
      </section>

      {isLobby && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-accent px-5 py-2.5 text-sm font-semibold text-void hover:bg-cyan-accent/90 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Settings
          </button>
        </div>
      )}
    </form>
  );
}