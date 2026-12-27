"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Loader2,
  Send,
  Skull,
} from "lucide-react";
import type { ScammerOpsPayload } from "@/lib/services/scammer-service";
import type { BribeTier } from "@/types/game";
import { cn } from "@/lib/utils/cn";

export function ScammerOpsPanel({ onBalanceChanged }: { onBalanceChanged: () => Promise<void> }) {
  const [data, setData] = useState<ScammerOpsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [managerId, setManagerId] = useState("");
  const [tier, setTier] = useState<BribeTier>("low");

  async function loadOps() {
    try {
      const res = await fetch("/api/participant/scammer/missions");
      const json = (await res.json()) as ScammerOpsPayload & { error?: string };
      if (!res.ok || !json.missions) {
        setError(json.error ?? "Failed to load covert operations.");
      } else {
        setData(json);
      }
    } catch {
      setError("Network error while loading covert operations.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch("/api/participant/scammer/missions");
        const json = (await res.json()) as ScammerOpsPayload & { error?: string };
        if (cancelled) return;
        if (!res.ok || !json.missions) {
          setError(json.error ?? "Failed to load covert operations.");
        } else {
          setData(json);
        }
      } catch {
        if (!cancelled) setError("Network error while loading covert operations.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCompleteMission(missionId: string) {
    setError(null);
    setSuccess(null);
    setBusyId(missionId);
    try {
      const res = await fetch("/api/participant/scammer/missions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ missionId }),
      });
      const json = (await res.json()) as {
        result?: { rewardAwarded: number; newBalance: number };
        error?: string;
      };
      if (!res.ok || !json.result) {
        setError(json.error ?? "Could not complete mission.");
        return;
      }
      setSuccess(`Mission completed! +${json.result.rewardAwarded} credits awarded.`);
      await Promise.all([loadOps(), onBalanceChanged()]);
    } catch {
      setError("Network error while completing mission.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendBribe(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!managerId) {
      setError("Select a Security Officer.");
      return;
    }
    setBusyId("bribe");
    try {
      const res = await fetch("/api/participant/scammer/bribes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ managerId, tier }),
      });
      const json = (await res.json()) as { offer?: { amount: number }; error?: string };
      if (!res.ok || !json.offer) {
        setError(json.error ?? "Could not send offer.");
        return;
      }
      setSuccess(`Private ${tier} offer (${json.offer.amount} credits) dispatched.`);
      setManagerId("");
      await Promise.all([loadOps(), onBalanceChanged()]);
    } catch {
      setError("Network error while sending offer.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="panel-card flex items-center justify-center gap-2 py-12 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-red-alert" />
        Loading covert ops...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-alert/40 bg-red-alert/10 px-4 py-3 text-xs text-red-alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-xl border border-green-verified/40 bg-green-verified/10 px-4 py-3 text-xs text-green-verified">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <section className="panel-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-red-alert">
            <Skull className="h-4 w-4" />
            Private Covert Missions
          </h2>
          <span className="font-mono text-xs text-ink-muted">
            Round Cap: {data?.earnedMissionCreditsThisRound ?? 0}/{data?.maxMissionCreditsPerRound ?? 250} credits
          </span>
        </div>

        {(data?.missions ?? []).length === 0 ? (
          <p className="text-xs text-ink-muted">No covert missions assigned yet.</p>
        ) : (
          <div className="space-y-3">
            {(data?.missions ?? []).map((m) => (
              <div key={m.id} className="rounded-xl border border-border-subtle bg-hull p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink-primary">{m.title}</p>
                  <span className="font-mono text-xs text-green-verified">+{m.reward} credits</span>
                </div>
                <p className="text-xs text-ink-secondary">{m.description}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-[10px] uppercase text-ink-muted">
                    {m.missionType.replaceAll("_", " ")} · {m.status}
                  </span>
                  {m.status !== "completed" && m.status !== "expired" && (
                    <button
                      type="button"
                      disabled={busyId !== null || data?.playerStatus !== "active"}
                      onClick={() => void handleCompleteMission(m.id)}
                      className="rounded-lg bg-red-alert px-3 py-1.5 text-xs font-semibold text-void hover:bg-red-alert/90 disabled:opacity-45"
                    >
                      {busyId === m.id ? "..." : "Claim Reward"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel-card p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-purple-accent">
          <Coins className="h-4 w-4" />
          Send Private Bribe Offer
        </h2>
        <form onSubmit={handleSendBribe} className="grid gap-3 sm:grid-cols-3">
          <select
            value={managerId}
            onChange={(e) => setManagerId(e.target.value)}
            className="rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-xs text-ink-primary"
            required
          >
            <option value="">Select Officer...</option>
            {(data?.officers ?? []).map((o) => (
              <option key={o.playerId} value={o.playerId}>
                {o.anonymousPlayerId}
              </option>
            ))}
          </select>

          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as BribeTier)}
            className="rounded-xl border border-border-subtle bg-hull px-3 py-2 font-mono text-xs text-ink-primary"
          >
            <option value="low">Low ({data?.bribeTiers.low ?? 150} cr)</option>
            <option value="medium">Medium ({data?.bribeTiers.medium ?? 300} cr)</option>
            <option value="high">High ({data?.bribeTiers.high ?? 500} cr)</option>
          </select>

          <button
            type="submit"
            disabled={busyId === "bribe" || data?.playerStatus !== "active"}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-accent px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-purple-accent/90 disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            Send Offer
          </button>
        </form>

        {(data?.sentBribes ?? []).length > 0 && (
          <div className="space-y-2 border-t border-border-subtle pt-3">
            {(data?.sentBribes ?? []).map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-hull px-3 py-2 font-mono text-xs"
              >
                <span className="text-ink-primary">
                  {b.managerAnonymousId} · {b.tier.toUpperCase()} ({b.amount} cr)
                </span>
                <span
                  className={cn(
                    "uppercase",
                    b.status === "accepted"
                      ? "text-green-verified"
                      : b.status === "rejected"
                        ? "text-red-alert"
                        : "text-amber-warn"
                  )}
                >
                  {b.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}