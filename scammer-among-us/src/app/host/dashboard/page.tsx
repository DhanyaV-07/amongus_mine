import { io } from "next/cache";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";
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
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-accent/40 bg-purple-accent/15 text-purple-accent">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-purple-accent">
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

        <LogoutButton />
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