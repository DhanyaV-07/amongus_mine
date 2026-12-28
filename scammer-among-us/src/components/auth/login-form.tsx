"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { loginSchema } from "@/lib/validations/auth";
import { cn } from "@/lib/utils/cn";

type LoginMode = "participant" | "host";

interface LoginFormProps {
  nextPath?: string;
  initialNotice?: string | null;
}

export function LoginForm({ nextPath, initialNotice = null }: LoginFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>(
    nextPath?.startsWith("/host") ? "host" : "participant"
  );
  const [identifier, setIdentifier] = useState("");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice);

  function switchMode(nextMode: LoginMode) {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    setIdentifier("");
    setSecret("");
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const payload =
      mode === "participant"
        ? { mode, participantIdentifier: identifier, passcode: secret }
        : { mode, email: identifier, password: secret };

    const parsed = loginSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your login details.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = nextPath
        ? `/api/auth/login?next=${encodeURIComponent(nextPath)}`
        : "/api/auth/login";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const data = (await response.json()) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "Authentication failed.");
        return;
      }

      const target = data.redirectTo ?? (mode === "host" ? "/host/dashboard" : "/participant/dashboard");
      router.replace(target);
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="panel-card cyan-glow w-full max-w-md p-6 sm:p-8">
      <div className="mb-6 flex rounded-xl border border-border-subtle bg-hull p-1">
        <button
          type="button"
          onClick={() => switchMode("participant")}
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
            mode === "participant"
              ? "border border-cyan-accent/35 bg-cyan-accent/15 text-cyan-accent"
              : "border border-transparent text-ink-secondary hover:text-ink-primary"
          )}
        >
          <UserRound className="h-4 w-4" />
          Crew Terminal
        </button>
        <button
          type="button"
          onClick={() => switchMode("host")}
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
            mode === "host"
              ? "border border-purple-accent/35 bg-purple-accent/15 text-purple-accent"
              : "border border-transparent text-ink-secondary hover:text-ink-primary"
          )}
        >
          <ShieldCheck className="h-4 w-4" />
          Host Bridge
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="login-identifier"
            className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-secondary"
          >
            {mode === "participant" ? "Assigned Roll Number / ID" : "Host Email"}
          </label>
          <input
            id="login-identifier"
            type={mode === "participant" ? "text" : "email"}
            autoComplete={mode === "participant" ? "username" : "email"}
            placeholder={
              mode === "participant" ? "e.g., 25011102059" : "host@event.domain"
            }
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            disabled={submitting}
            className="w-full rounded-xl border border-border-subtle bg-hull px-4 py-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-cyan-accent focus:outline-none focus:ring-2 focus:ring-cyan-accent/25 disabled:opacity-60"
          />
        </div>

        <div>
          <label
            htmlFor="login-secret"
            className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-secondary"
          >
            {mode === "participant" ? "Access Passcode" : "Password"}
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="login-secret"
              type={showSecret ? "text" : "password"}
              autoComplete="current-password"
              placeholder={
                mode === "participant" ? "Roll number or assigned passcode" : "Enter Host password"
              }
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              disabled={submitting}
              className="w-full rounded-xl border border-border-subtle bg-hull py-3 pl-10 pr-11 text-sm text-ink-primary placeholder:text-ink-muted focus:border-cyan-accent focus:outline-none focus:ring-2 focus:ring-cyan-accent/25 disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowSecret((prev) => !prev)}
              aria-label={showSecret ? "Hide secret" : "Show secret"}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink-primary"
            >
              {showSecret ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-alert/40 bg-red-alert/10 px-3.5 py-2.5 text-sm text-red-alert"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && !error && (
          <div
            role="status"
            className="rounded-xl border border-amber-warn/40 bg-amber-warn/10 px-3.5 py-2.5 text-sm text-amber-warn"
          >
            {notice}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className={cn(
            "flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-all focus:outline-none focus:ring-2 disabled:opacity-60",
            mode === "participant"
              ? "bg-cyan-accent text-void hover:bg-cyan-accent/90 focus:ring-cyan-accent/40"
              : "bg-purple-accent text-ink-primary hover:bg-purple-accent/90 focus:ring-purple-accent/40"
          )}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === "participant" ? "Enter Control Room" : "Sign In as Host"}
        </button>
      </form>

      <p className="mt-5 text-center text-xs leading-relaxed text-ink-muted">
        Preloaded roster access only. Accounts and roles are assigned securely by
        the Game Master — no self-registration or role selection.
      </p>
    </div>
  );
}