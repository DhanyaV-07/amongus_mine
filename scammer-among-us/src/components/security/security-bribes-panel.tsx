"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Coins, Loader2 } from "lucide-react";
import type { SecurityBribesPayload } from "@/lib/services/scammer-service";
import { cn } from "@/lib/utils/cn";

export function SecurityBribesPanel({ onResponded }: { onResponded: () => Promise<void> }) {
  const [data, setData] = useState<SecurityBribesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadBribes() {
    try {
      const res = await fetch("/api/security/bribes");
      const json = (await res.json()) as SecurityBribesPayload & { error?: string };
      if (!res.ok || !json.offers) {
        setError(json.error ?? "Failed to load bribe offers.");
      } else {
        setData(json);
      }
    } catch {
      setError("Network error while loading bribe offers.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch("/api/security/bribes");
        const json = (await res.json()) as SecurityBribesPayload & { error?: string };
        if (cancelled) return;
        if (!res.ok || !json.offers) {
          setError(json.error ?? "Failed to load bribe offers.");
        } else {
          setData(json);
        }
      } catch {
        if (!cancelled) setError("Network error while loading bribe offers.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  async function respond(bribeId: string, decision: "accepted" | "rejected") {
    setError(null);
    setNotice(null);
    setBusyId(bribeId);
    try {
      const res = await fetch(`/api/security/bribes/${bribeId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const json = (await res.json()) as {
        result?: { decision: string; amount: number; integrityPenalty: number };
        error?: string;
      };
      if (!res.ok || !json.result) {
        setError(json.error ?? "Could not process offer.");
        return;
      }
      setNotice(
        json.result.decision === "accepted"
          ? `Accepted +${json.result.amount} cr now (end-game integrity penalty of ${json.result.integrityPenalty} cr applies at debrief).`
          : "Offer rejected cleanly (+50 cr ethical conduct bonus)."
      );
      await Promise.all([loadBribes(), onResponded()]);
    } catch {
      setError("Network error while responding to offer.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="panel-card flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-purple-accent" />
        Checking private offers...
      </div>
    );
  }

  return (
    <section className="panel-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
          <Coins className="h-4 w-4 text-amber-warn" />
          Private Bribe Offers ({data?.offers.length ?? 0})
        </h2>
        <span className="font-mono text-xs text-ink-muted">
          Integrity Multiplier: {data?.integrityMultiplier ?? 0}x
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-alert/40 bg-red-alert/10 px-3.5 py-2.5 text-xs text-red-alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-green-verified/40 bg-green-verified/10 px-3.5 py-2.5 text-xs text-green-verified">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {(data?.offers ?? []).length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-subtle bg-hull/60 px-4 py-8 text-center text-sm text-ink-muted">
          No private offers received.
        </p>
      ) : (
        <div className="space-y-2.5">
          {(data?.offers ?? []).map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-hull p-4">
              <div className="space-y-0.5 text-xs">
                <p className="font-mono font-bold text-amber-warn">
                  {o.tier.toUpperCase()} TIER — {o.amount} Credits
                </p>
                <p className="font-mono text-ink-muted">
                  From: <span className="text-ink-primary">{o.scammerAnonymousId}</span> ·{" "}
                  <span
                    className={cn(
                      "uppercase",
                      o.status === "accepted"
                        ? "text-green-verified"
                        : o.status === "rejected"
                          ? "text-red-alert"
                          : "text-amber-warn"
                    )}
                  >
                    {o.status}
                  </span>
                </p>
              </div>
              {o.status === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void respond(o.id, "accepted")}
                    className="rounded-lg border border-amber-warn/45 bg-amber-warn/15 px-3 py-1.5 text-xs font-semibold text-amber-warn"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void respond(o.id, "rejected")}
                    className="rounded-lg border border-border-subtle bg-panel px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}