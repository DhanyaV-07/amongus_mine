import { io } from "next/cache";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { requireSecurityManagerPage } from "@/lib/auth/session";
import { getSecurityConsolePayload } from "@/lib/services/security-service";
import { SecurityConsoleClient } from "@/components/security/security-console-client";
import { LoadingShell } from "@/components/shared/loading-shell";
import { LogoutButton } from "@/components/shared/logout-button";

async function SecurityDashboardContent() {
  await io();
  const ctx = await requireSecurityManagerPage();
  const player = ctx.activePlayer!;
  const initialData = await getSecurityConsolePayload(ctx);

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="panel-card mb-6 flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-accent/40 bg-purple-accent/15 text-purple-accent">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-purple-accent">
              Private Clearance · Security Officer
            </p>
            <h1 className="text-xl font-bold text-ink-primary">
              Security Investigation Console
            </h1>
            <p className="font-mono text-xs text-ink-muted">
              {ctx.profile.displayName} · Public ID:{" "}
              <span className="text-cyan-accent">{ctx.profile.anonymousPlayerId}</span> ·{" "}
              {player.gameName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/participant/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-hull px-3.5 py-2 text-xs font-medium text-ink-secondary hover:border-cyan-accent/40 hover:text-cyan-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Crew Terminal
          </Link>
          <LogoutButton />
        </div>
      </header>

      <SecurityConsoleClient initialData={initialData} />
    </div>
  );
}

export default function SecurityDashboardPage() {
  return (
    <Suspense fallback={<LoadingShell label="Verifying Security clearance..." />}>
      <SecurityDashboardContent />
    </Suspense>
  );
}