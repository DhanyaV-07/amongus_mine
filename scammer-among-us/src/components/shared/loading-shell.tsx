import { CrewmateAvatar } from "@/components/shared/crewmate-avatar";

export function LoadingShell({ label = "Establishing secure link..." }: { label?: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="panel-card cyan-glow animate-pop-in w-full max-w-md space-y-4 p-8 text-center">
        <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 animate-ping rounded-full bg-cyan-accent/15" />
          <CrewmateAvatar seed="loading-scanner" size={62} className="animate-float-bob relative z-10" />
        </div>
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-cyan-accent">
          {label}
        </p>
      </div>
    </main>
  );
}
