import "server-only";
import crypto from "crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

interface CluePlayerRow {
  id: string;
  player_role: string;
  status: string;
  profiles:
    | { anonymous_player_id: string }
    | { anonymous_player_id: string }[]
    | null;
}

function getAnonId(row: CluePlayerRow): string {
  const prof = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return prof?.anonymous_player_id ?? "UNKNOWN";
}

function deterministicScore(seed: string, id: string): string {
  return crypto.createHash("sha256").update(`${seed}:${id}`).digest("hex");
}

function pickDeterministic<T extends { id: string }>(
  items: T[],
  count: number,
  seed: string
): T[] {
  return [...items]
    .sort((a, b) => deterministicScore(seed, a.id).localeCompare(deterministicScore(seed, b.id)))
    .slice(0, count);
}

/**
 * Dynamically creates or updates a game-wide forensic clue record referencing
 * an actual active impostor's anonymous player ID (PLY-XXX).
 *
 * - Round 1: Narrowed suspect pool (up to 4 IDs including an active impostor)
 * - Round 2: Pairwise flagged relay activity (2 IDs including an active impostor)
 * - Round 3+: Direct verified anomaly trace pointing to an active impostor ID
 */
export async function syncDynamicImpostorClues(
  gameId: string,
  roundNumber: number
): Promise<void> {
  if (roundNumber < 1) return;

  const admin = createSupabaseAdminClient();
  const { data: rows, error } = await admin
    .from("game_players")
    .select("id, player_role, status, profiles(anonymous_player_id)")
    .eq("game_id", gameId)
    .neq("status", "neutralised");

  if (error || !rows || rows.length === 0) return;

  const players = rows as unknown as CluePlayerRow[];
  const scammers = players.filter((p) => p.player_role === "scammer");
  const others = players.filter((p) => p.player_role !== "scammer");

  if (scammers.length === 0) return;

  const seed = `${gameId}:impostor-clue`;
  const primaryScammer = pickDeterministic(scammers, 1, seed)[0];
  const scammerAnonId = getAnonId(primaryScammer);

  let upsertedRefCode = "CLUE-R3";
  if (roundNumber === 1) {
    upsertedRefCode = "CLUE-R1";
    const decoys = pickDeterministic(others, 3, `${seed}:r1`);
    const pool = pickDeterministic([primaryScammer, ...decoys], 4, `${seed}:r1-order`).map(
      getAnonId
    );

    await admin.from("evidence_records").upsert(
      {
        game_id: gameId,
        evidence_type: "account_activity",
        ref_code: upsertedRefCode,
        title: "Forensic Sweep R1 — Narrowed Suspect Pool",
        access_scope: "game_wide",
        content: {
          round: 1,
          status: "partial_match",
          flagged_player_ids: pool,
          summary: `Automated relay audit flagged unusual metadata linked to one of the following player IDs: ${pool.join(", ")}.`,
          note: "Cross-check behavior and later round sweeps before filing your report.",
        },
      },
      { onConflict: "game_id,ref_code" }
    );
  } else if (roundNumber === 2) {
    upsertedRefCode = "CLUE-R2";
    const decoy = pickDeterministic(others, 1, `${seed}:r2`);
    const pair = pickDeterministic([primaryScammer, ...decoy], 2, `${seed}:r2-order`).map(
      getAnonId
    );

    await admin.from("evidence_records").upsert(
      {
        game_id: gameId,
        evidence_type: "account_activity",
        ref_code: upsertedRefCode,
        title: "Forensic Sweep R2 — Flagged Relay Activity",
        access_scope: "game_wide",
        content: {
          round: 2,
          status: "high_suspicion",
          flagged_player_ids: pair,
          summary: `Unverified override relay packets matched one of these two terminals: ${pair.join(" or ")}.`,
          note: "Compare with Round 1 sweep (CLUE-R1) and watch for suspicious credit jumps or offers.",
        },
      },
      { onConflict: "game_id,ref_code" }
    );
  } else {
    // Round 3 or later / final round: strong forensic trace naming the active impostor
    await admin.from("evidence_records").upsert(
      {
        game_id: gameId,
        evidence_type: "account_activity",
        ref_code: upsertedRefCode,
        title: "Forensic Sweep R3 — Verified Anomaly Trace",
        access_scope: "game_wide",
        content: {
          round: roundNumber,
          status: "trace_confirmed",
          flagged_player_id: scammerAnonId,
          summary: `Deep packet trace linked covert relay activity directly to terminal ${scammerAnonId}.`,
          note: "Use this evidence reference (CLUE-R3) if filing a report or issuing a Security verdict.",
        },
      },
      { onConflict: "game_id,ref_code" }
    );
  }

  // Also link the dynamic clue directly into this round's tasks via task_evidence
  // so players inspecting Verify on any round mission definitely see it.
  const [{ data: clueRow }, { data: roundTasks }] = await Promise.all([
    admin
      .from("evidence_records")
      .select("id")
      .eq("game_id", gameId)
      .eq("ref_code", upsertedRefCode)
      .maybeSingle(),
    admin
      .from("tasks")
      .select("id")
      .eq("game_id", gameId)
      .eq("round_number", roundNumber)
      .eq("status", "active"),
  ]);

  if (clueRow?.id && (roundTasks ?? []).length > 0) {
    await admin.from("task_evidence").upsert(
      (roundTasks ?? []).map((t) => ({
        task_id: t.id,
        evidence_id: clueRow.id,
      })),
      { onConflict: "task_id,evidence_id", ignoreDuplicates: true }
    );
  }
}
