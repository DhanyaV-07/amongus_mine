import { io } from "next/cache";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Radio } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { LoadingShell } from "@/components/shared/loading-shell";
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
    <main className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-8 max-w-md text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-accent/30 bg-cyan-accent/10 px-3.5 py-1 text-xs font-medium uppercase tracking-widest text-cyan-accent">
          <Radio className="h-3.5 w-3.5" />
          QOK Simulation Deck
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
          SCAMMER <span className="text-cyan-accent">AMONG US?!</span>
        </h1>
        <p className="mt-2 font-mono text-xs uppercase tracking-[0.22em] text-ink-secondary">
          Trust. Verify. Survive.
        </p>
      </div>

      <Suspense fallback={<LoadingShell label="Checking terminal access..." />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>

      <footer className="mt-8 text-center font-mono text-[11px] text-ink-muted">
        Fictional credits only · No real payments, OTPs, or external credentials
      </footer>
    </main>
  );
}