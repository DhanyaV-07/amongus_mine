import { io } from "next/cache";
import { Suspense } from "react";
import Link from "next/link";
import { ShieldCheck, Terminal, Trophy } from "lucide-react";
import { requireParticipantPage } from "@/lib/auth/session";
import { listParticipantTasks } from "@/lib/services/participant-task-service";
import { getParticipantDashboardExtras } from "@/lib/services/participant-dashboard-service";
import { ParticipantTerminalClient } from "@/components/participant/participant-terminal-client";
import { LoadingShell } from "@/components/shared/loading-shell";
import { LogoutButton } from "@/components/shared/logout-button";

async function ParticipantDashboardContent() {
  await io();
  const ctx = await requireParticipantPage();

  const [initialTasks, initialExtras] = await Promise.all([
    listParticipantTasks(ctx),
    getParticipantDashboardExtras(ctx),
  ]);

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="panel-card mb-6 flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-accent/40 bg-cyan-accent/15 text-cyan-accent">
            <Terminal className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-accent">
              Crew Terminal · {initialExtras.roleLabel}
            </p>
            <h1 className="text-xl font-bold text-ink-primary">
              {ctx.profile.displayName}{" "}
              <span className="font-mono text-sm font-medium text-cyan-accent">
                ({ctx.profile.anonymousPlayerId})
              </span>
            </h1>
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
            Live Board
          </Link>
          {initialExtras.role === "security_manager" && (
            <Link
              href="/security/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-accent/45 bg-purple-accent/15 px-3.5 py-2 text-xs font-semibold text-purple-accent hover:bg-purple-accent/25"
            >
              <ShieldCheck className="h-4 w-4" />
              Open Security Console
            </Link>
          )}
          <LogoutButton />
        </div>
      </header>

      <ParticipantTerminalClient initialTasks={initialTasks} initialExtras={initialExtras} />
    </div>
  );
}

export default function ParticipantDashboardPage() {
  return (
    <Suspense fallback={<LoadingShell label="Opening Crew Terminal..." />}>
      <ParticipantDashboardContent />
    </Suspense>
  );
}