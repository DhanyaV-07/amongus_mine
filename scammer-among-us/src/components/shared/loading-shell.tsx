export function LoadingShell({ label = "Establishing secure link..." }: { label?: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="panel-card w-full max-w-md space-y-4 p-8 text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-cyan-accent/25 border-t-cyan-accent" />
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-ink-secondary">
          {label}
        </p>
      </div>
    </main>
  );
}