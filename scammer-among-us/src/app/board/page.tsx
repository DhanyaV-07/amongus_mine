import { io } from "next/cache";
import { Suspense } from "react";
import Link from "next/link";
import { Radio } from "lucide-react";
import { getPublicBoardPayload } from "@/lib/services/public-board-service";
import { PublicBoardClient } from "@/components/board/public-board-client";
import { LoadingShell } from "@/components/shared/loading-shell";

async function BoardContent() {
  await io();
  const initialData = await getPublicBoardPayload();

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="panel-card mb-6 flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-accent/40 bg-cyan-accent/15 text-cyan-accent">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-accent">
              Spectator Mode · Live Telemetry
            </p>
            <h1 className="text-xl font-bold text-ink-primary">
              SCAMMER AMONG US?! Public Board
            </h1>
          </div>
        </div>

        <Link
          href="/login"
          className="rounded-xl border border-border-subtle bg-hull px-4 py-2 text-xs font-semibold text-ink-secondary hover:border-cyan-accent/40 hover:text-cyan-accent"
        >
          Sign In
        </Link>
      </header>

      <PublicBoardClient initialData={initialData} />
    </div>
  );
}

export default function PublicBoardPage() {
  return (
    <Suspense fallback={<LoadingShell label="Loading live board..." />}>
      <BoardContent />
    </Suspense>
  );
}