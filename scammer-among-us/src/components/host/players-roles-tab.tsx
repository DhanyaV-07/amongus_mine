"use client";

import { useState } from "react";
import { Download, Loader2, Shield, Shuffle, Users } from "lucide-react";
import type { HostGameDetail, ImportResultItem } from "@/lib/services/host-service";
import type { PlayerRole } from "@/types/game";
import { cn } from "@/lib/utils/cn";

interface PlayersRolesTabProps {
  detail: HostGameDetail;
  onSyncGame: () => Promise<void>;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

const ROLE_LABELS: Record<PlayerRole, string> = {
  crew_member: "Crew Member",
  scammer: "Impostor",
  security_manager: "Security Officer",
};

const ROLE_STYLES: Record<PlayerRole, string> = {
  crew_member: "border-cyan-accent/35 bg-cyan-accent/10 text-cyan-accent",
  scammer: "border-red-alert/35 bg-red-alert/10 text-red-alert",
  security_manager: "border-purple-accent/35 bg-purple-accent/10 text-purple-accent",
};

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function PlayersRolesTab({
  detail,
  onSyncGame,
  onError,
  onSuccess,
}: PlayersRolesTabProps) {
  const [bulkInput, setBulkInput] = useState("");
  const [useRollAsPasscode, setUseRollAsPasscode] = useState(true);
  const [importResults, setImportResults] = useState<ImportResultItem[] | null>(null);
  const [scammerCount, setScammerCount] = useState(String(detail.game.initialScammerCount));
  const [securityCount, setSecurityCount] = useState(String(detail.game.securityManagerCount));
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const isLobby = detail.game.status === "lobby";
  const players = detail.players;
  const roleCounts = {
    crew_member: players.filter((p) => p.playerRole === "crew_member").length,
    scammer: players.filter((p) => p.playerRole === "scammer").length,
    security_manager: players.filter((p) => p.playerRole === "security_manager").length,
  };
  const hasNewPasscodes = (importResults ?? []).some((r) => r.temporaryPasscode !== null);

  async function handleImport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setImportResults(null);

    const rawLines = bulkInput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const participants = rawLines
      .map((line) => line.split(",").map((part) => part.trim()))
      .filter((parts, index) => {
        if (index === 0 && /^(roll|id|identifier)/i.test(parts[0] ?? "")) {
          return false;
        }
        return parts.length >= 2;
      })
      .map((parts) => {
        const explicitPasscode = parts[2] && parts[2].length > 0 ? parts[2] : undefined;
        const autoPasscode =
          !explicitPasscode && useRollAsPasscode && parts[0].length >= 6
            ? parts[0].toUpperCase()
            : undefined;
        return {
          participantIdentifier: parts[0],
          displayName: parts[1],
          passcode: explicitPasscode ?? autoPasscode,
        };
      });

    if (participants.length === 0) {
      onError("Enter one participant per line: ROLL_NUMBER, Display Name (optional ,Passcode).");
      return;
    }

    setBusyAction("import");
    try {
      const response = await fetch(`/api/host/games/${detail.game.id}/players`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participants }),
      });

      const data = (await response.json()) as {
        results?: ImportResultItem[];
        error?: string;
      };

      if (!response.ok || !data.results) {
        onError(data.error ?? "Import failed.");
        return;
      }

      setImportResults(data.results);
      setBulkInput("");
      await onSyncGame();

      const created = data.results.filter((r) => r.outcome === "created").length;
      const enrolled = data.results.filter((r) => r.outcome === "enrolled_existing").length;
      onSuccess(
        `Processed ${data.results.length} row(s): ${created} created, ${enrolled} existing enrolled. Download passcodes now — shown once.`
      );
    } catch {
      onError("Network error while importing participants.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleManualRoleChange(playerId: string, role: PlayerRole) {
    setBusyAction(`role-${playerId}`);
    try {
      const response = await fetch(`/api/host/games/${detail.game.id}/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "manual", playerId, role }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Could not update role.");
        return;
      }
      await onSyncGame();
      onSuccess(`Updated role to ${ROLE_LABELS[role]}.`);
    } catch {
      onError("Network error while updating role.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRandomizeRoles() {
    setBusyAction("randomize");
    try {
      const response = await fetch(`/api/host/games/${detail.game.id}/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "randomize",
          scammerCount: Number(scammerCount),
          securityManagerCount: Number(securityCount),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        onError(data.error ?? "Could not randomize roles.");
        return;
      }
      await onSyncGame();
      onSuccess(
        `Randomized roles: ${scammerCount} Impostor(s), ${securityCount} Security Officer(s), remaining Crew.`
      );
    } catch {
      onError("Network error while randomizing roles.");
    } finally {
      setBusyAction(null);
    }
  }

  function handleDownloadCsv() {
    if (!importResults) return;
    const rows = importResults.filter((r) => r.temporaryPasscode !== null);
    if (rows.length === 0) return;

    const header = ["Roll_Number", "Display_Name", "Anonymous_ID", "Temporary_Passcode"].join(",");
    const body = rows
      .map((r) =>
        [
          escapeCsvCell(r.participantIdentifier),
          escapeCsvCell(r.displayName),
          escapeCsvCell(r.anonymousPlayerId ?? ""),
          escapeCsvCell(r.temporaryPasscode ?? ""),
        ].join(",")
      )
      .join("\n");

    const blob = new Blob([`${header}\n${body}\n`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "scammer-among-us-passcodes.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="panel-card p-5 sm:p-6 lg:col-span-3">
          <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-ink-primary">
            <Users className="h-4 w-4 text-cyan-accent" />
            Preload Participant Roster
          </h2>
          <p className="mb-4 text-xs text-ink-muted">
            One participant per line:{" "}
            <span className="font-mono text-ink-secondary">ROLL_NO, Display Name</span> (optional 3rd
            column: custom passcode, min 6 chars).
          </p>

          <form onSubmit={handleImport} className="space-y-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-hull/60 px-3 py-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={useRollAsPasscode}
                onChange={(e) => setUseRollAsPasscode(e.target.checked)}
                disabled={!isLobby || busyAction === "import"}
                className="h-3.5 w-3.5 accent-cyan-400"
              />
              <span>
                Use <span className="font-mono text-cyan-accent">ROLL_NO</span> itself as the
                passcode when column 3 is blank (for roll numbers ≥ 6 chars; uppercase letters).
              </span>
            </label>
            <textarea
              rows={5}
              value={bulkInput}
              onChange={(e) => setBulkInput(e.target.value)}
              disabled={!isLobby || busyAction === "import"}
              placeholder={"25011102001, Alice\n25011102002, Bob\n25011102003, Carol, CustomPass1"}
              className="w-full rounded-xl border border-border-subtle bg-hull px-4 py-3 font-mono text-xs leading-relaxed text-ink-primary placeholder:text-ink-muted focus:border-cyan-accent focus:outline-none disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={!isLobby || busyAction === "import"}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-accent px-4 py-2.5 text-sm font-semibold text-void hover:bg-cyan-accent/90 disabled:opacity-60"
              >
                {busyAction === "import" && <Loader2 className="h-4 w-4 animate-spin" />}
                Import into Lobby
              </button>
              {!isLobby && (
                <span className="text-xs text-amber-warn">
                  Roster import is locked after Lobby closes.
                </span>
              )}
            </div>
          </form>

          {importResults && (
            <div className="mt-5 rounded-xl border border-border-subtle bg-hull p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-warn">
                  One-Time Credentials Output
                </p>
                {hasNewPasscodes && (
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-accent/40 bg-cyan-accent/10 px-3 py-1.5 text-xs font-medium text-cyan-accent hover:bg-cyan-accent/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Passcodes CSV
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="border-b border-border-subtle font-mono text-[11px] uppercase text-ink-muted">
                    <tr>
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 pr-3">Anon</th>
                      <th className="py-2 pr-3">Passcode</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/50 font-mono">
                    {importResults.map((row) => (
                      <tr key={`${row.participantIdentifier}-${row.outcome}`}>
                        <td className="py-2 pr-3 text-ink-primary">{row.participantIdentifier}</td>
                        <td className="py-2 pr-3 text-cyan-accent">
                          {row.anonymousPlayerId ?? "—"}
                        </td>
                        <td className="py-2 pr-3 text-green-verified">
                          {row.temporaryPasscode ?? "—"}
                        </td>
                        <td className="py-2 text-ink-secondary">{row.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section className="panel-card p-5 sm:p-6 lg:col-span-2">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-ink-primary">
            <Shield className="h-4 w-4 text-purple-accent" />
            Role Distribution
          </h2>

          <div className="mb-5 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-cyan-accent/25 bg-cyan-accent/10 p-3">
              <p className="font-mono text-xl font-bold text-cyan-accent">
                {roleCounts.crew_member}
              </p>
              <p className="text-[11px] text-ink-secondary">Crew</p>
            </div>
            <div className="rounded-xl border border-red-alert/25 bg-red-alert/10 p-3">
              <p className="font-mono text-xl font-bold text-red-alert">{roleCounts.scammer}</p>
              <p className="text-[11px] text-ink-secondary">Impostors</p>
            </div>
            <div className="rounded-xl border border-purple-accent/25 bg-purple-accent/10 p-3">
              <p className="font-mono text-xl font-bold text-purple-accent">
                {roleCounts.security_manager}
              </p>
              <p className="text-[11px] text-ink-secondary">Security</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                  Impostors
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={scammerCount}
                  onChange={(e) => setScammerCount(e.target.value)}
                  disabled={!isLobby}
                  className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm text-ink-primary focus:border-purple-accent focus:outline-none disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs uppercase tracking-wider text-ink-secondary">
                  Security Officers
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={securityCount}
                  onChange={(e) => setSecurityCount(e.target.value)}
                  disabled={!isLobby}
                  className="w-full rounded-xl border border-border-subtle bg-hull px-3 py-2 text-sm text-ink-primary focus:border-purple-accent focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleRandomizeRoles}
              disabled={!isLobby || players.length < 3 || busyAction === "randomize"}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-purple-accent/45 bg-purple-accent/15 px-4 py-2.5 text-sm font-semibold text-purple-accent hover:bg-purple-accent/25 disabled:opacity-50"
            >
              {busyAction === "randomize" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Shuffle className="h-4 w-4" />
              )}
              Randomize Roles Fairly
            </button>
            <p className="text-xs leading-relaxed text-ink-muted">
              Uses cryptographic shuffling and updates each player&apos;s private target balance
              automatically. Direct role edits lock once the game leaves Lobby.
            </p>
          </div>
        </section>
      </div>

      <section className="panel-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink-primary">
            Enrolled Roster ({players.length})
          </h2>
          <span className="font-mono text-xs text-ink-muted">
            Game Status: {detail.game.status.replaceAll("_", " ").toUpperCase()}
          </span>
        </div>

        {players.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
            No participants enrolled in this game yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-border-subtle font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="py-2.5 pr-4">Roll / ID</th>
                  <th className="py-2.5 pr-4">Name</th>
                  <th className="py-2.5 pr-4">Public ID</th>
                  <th className="py-2.5 pr-4">Role (Host Only)</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Balance</th>
                  <th className="py-2.5">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/50">
                {players.map((player) => (
                  <tr key={player.id} className="hover:bg-panel-elevated/40">
                    <td className="py-3 pr-4 font-mono text-xs text-ink-primary">
                      {player.participantIdentifier}
                    </td>
                    <td className="py-3 pr-4 text-ink-primary">{player.displayName}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-cyan-accent">
                      {player.anonymousPlayerId}
                    </td>
                    <td className="py-3 pr-4">
                      {isLobby ? (
                        <select
                          aria-label={`Role for ${player.displayName}`}
                          value={player.playerRole}
                          disabled={busyAction === `role-${player.id}`}
                          onChange={(e) =>
                            handleManualRoleChange(player.id, e.target.value as PlayerRole)
                          }
                          className={cn(
                            "rounded-lg border px-2.5 py-1 text-xs font-medium focus:outline-none",
                            ROLE_STYLES[player.playerRole]
                          )}
                        >
                          <option value="crew_member" className="bg-panel text-ink-primary">
                            Crew Member
                          </option>
                          <option value="scammer" className="bg-panel text-ink-primary">
                            Impostor
                          </option>
                          <option value="security_manager" className="bg-panel text-ink-primary">
                            Security Officer
                          </option>
                        </select>
                      ) : (
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                            ROLE_STYLES[player.playerRole]
                          )}
                        >
                          {ROLE_LABELS[player.playerRole]}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs uppercase text-ink-secondary">
                      {player.status}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-green-verified">
                      {player.currentBalance.toLocaleString()}
                    </td>
                    <td className="py-3 font-mono text-xs text-ink-secondary">
                      {player.targetBalance.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}