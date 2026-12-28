import { io } from "next/cache";
import { Suspense } from "react";
import Link from "next/link";
import { ShieldCheck, Trophy } from "lucide-react";
import { requireHostPage } from "@/lib/auth/session";
import { getHostGameDetail, listHostGames } from "@/lib/services/host-service";
import { getGameReadiness, getGameSettingsDetail } from "@/lib/services/host-settings-service";
import { listGameEvidence, listGameTasks } from "@/lib/services/host-content-service";
import { listGameAuditLogs } from "@/lib/services/host-controls-service";
import {
  HostDashboardClient,
  type InitialHostBundle,
} from "@/components/host/host-dashboard-client";
import { LoadingShell } from "@/components/shared/loading-shell";
import { LogoutButton } from "@/components/shared/logout-button";
import { CrewmateAvatar } from "@/components/shared/crewmate-avatar";

async function HostDashboardContent() {
  await io();
  const ctx = await requireHostPage();
  const games = await listHostGames();

  let initialBundle: InitialHostBundle | null = null;
  if (games.length > 0) {
    const gameId = games[0].id;
    const [detail, settings, readiness, evidence, tasks, logs] = await Promise.all([
      getHostGameDetail(gameId),
      getGameSettingsDetail(gameId),
      getGameReadiness(gameId),
      listGameEvidence(gameId),
      listGameTasks(gameId),
      listGameAuditLogs(gameId, 100),
    ]);
    initialBundle = { detail, settings, readiness, evidence, tasks, logs };
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="panel-card mb-6 flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <CrewmateAvatar
            seed="host-bridge-crown"
            size={48}
            isLeader
            suitColorOverride="#a855f7"
            className="shrink-0"
          />
          <div>
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-purple-accent">
              <ShieldCheck className="h-3.5 w-3.5" />
              Host Bridge · Game Master
            </p>
            <h1 className="text-xl font-bold text-ink-primary">
              SCAMMER AMONG US?! Control Panel
            </h1>
            <p className="font-mono text-xs text-ink-muted">
              Signed in as {ctx.profile.displayName} ({ctx.profile.participantIdentifier})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/board"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-arcade inline-flex items-center gap-1.5 rounded-xl border-2 border-border-subtle bg-hull px-3.5 py-2 text-xs font-semibold text-cyan-accent hover:border-cyan-accent/55"
          >
            <Trophy className="h-4 w-4 text-amber-warn" />
            Open Live Board
          </Link>
          <LogoutButton />
        </div>
      </header>

      <HostDashboardClient initialGames={games} initialBundle={initialBundle} />
    </div>
  );
}

export default function HostDashboardPage() {
  return (
    <Suspense fallback={<LoadingShell label="Opening Host Bridge..." />}>
      <HostDashboardContent />
    </Suspense>
  );
}