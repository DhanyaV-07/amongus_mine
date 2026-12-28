import { io } from "next/cache";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { LoadingShell } from "@/components/shared/loading-shell";
import { CrewmateAvatar } from "@/components/shared/crewmate-avatar";
import { getAuthContext } from "@/lib/auth/session";

const REASON_MESSAGES: Record<string, string> = {
  auth_required: "Please sign in with your assigned credentials to access that terminal.",
};

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  await io();
  const ctx = await getAuthContext();
  if (ctx) {
    redirect(ctx.role === "host" ? "/host/dashboard" : "/participant/dashboard");
  }

  const params = await searchParams;
  const initialNotice = params.reason ? REASON_MESSAGES[params.reason] ?? null : null;

  return <LoginForm nextPath={params.next} initialNotice={initialNotice} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      {/* Floating cartoon crewmates backdrop */}
      <div className="pointer-events-none hidden md:block">
        <CrewmateAvatar
          seed="crew-red"
          size={68}
          suitColorOverride="#ef4444"
          className="animate-float-bob fixed left-[8%] top-[22%] opacity-90 drop-shadow-[0_10px_18px_rgba(0,0,0,0.6)]"
        />
        <CrewmateAvatar
          seed="crew-cyan"
          size={58}
          suitColorOverride="#22d3ee"
          className="animate-float-bob-slow fixed right-[10%] top-[18%] opacity-90 drop-shadow-[0_10px_18px_rgba(0,0,0,0.6)]"
        />
        <CrewmateAvatar
          seed="crew-purple"
          size={52}
          suitColorOverride="#a855f7"
          className="animate-float-bob-slow fixed left-[14%] bottom-[16%] opacity-80 drop-shadow-[0_10px_18px_rgba(0,0,0,0.6)]"
        />
        <CrewmateAvatar
          seed="crew-amber"
          size={62}
          suitColorOverride="#f59e0b"
          className="animate-float-bob fixed right-[12%] bottom-[14%] opacity-85 drop-shadow-[0_10px_18px_rgba(0,0,0,0.6)]"
        />
      </div>

      <div className="animate-pop-in mb-8 max-w-md text-center">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink-primary drop-shadow-[0_3px_0_#020617] sm:text-5xl">
          SCAMMER <span className="text-cyan-accent">AMONG US?!</span>
        </h1>
        <p className="mt-2.5 font-mono text-xs font-semibold uppercase tracking-[0.24em] text-amber-warn">
          Trust · Verify · Survive
        </p>
      </div>

      <Suspense fallback={<LoadingShell label="Checking terminal access..." />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>

      <footer className="mt-8 flex flex-col items-center gap-3 text-center font-mono text-[11px] text-ink-muted">
        <Link
          href="/board"
          className="btn-arcade inline-flex items-center gap-1.5 rounded-xl border-2 border-border-subtle bg-hull px-3.5 py-2 text-xs font-semibold text-cyan-accent hover:border-cyan-accent/55"
        >
          <Trophy className="h-3.5 w-3.5 text-amber-warn" />
          View Live Crew Status Board
        </Link>
      </footer>
    </main>
  );
}