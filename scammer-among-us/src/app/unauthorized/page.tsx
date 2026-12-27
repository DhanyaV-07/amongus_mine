import Link from "next/link";
import { ShieldOff } from "lucide-react";

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="panel-card w-full max-w-md space-y-5 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-alert/40 bg-red-alert/10 text-red-alert">
          <ShieldOff className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-ink-primary">Access Restricted</h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Your assigned clearance does not permit access to this terminal.
          </p>
        </div>
        <Link
          href="/login"
          className="inline-flex w-full items-center justify-center rounded-xl bg-cyan-accent px-4 py-2.5 text-sm font-semibold text-void hover:bg-cyan-accent/90"
        >
          Return to Authorized Terminal
        </Link>
      </div>
    </main>
  );
}