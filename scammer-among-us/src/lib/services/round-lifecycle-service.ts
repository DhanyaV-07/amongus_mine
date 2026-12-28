import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import { expireOverdueInvestigations } from "@/lib/services/security-service";
import {
  applyEndGameBribeIntegrityPenalties,
  expireOverdueBribes,
} from "@/lib/services/scammer-service";
import { syncDynamicImpostorClues } from "@/lib/services/impostor-clue-service";
import { DEFAULT_SCORING } from "@/constants/game-defaults";
import type { GameStatus, ScoringConfiguration } from "@/types/game";

export interface SweepSummary {
  gameId: string;
  ignoredAssignmentsCount: number;
  expiredInvestigationsCount: number;
  sweptAt: string;
}

export interface AdvanceRoundResult {
  gameId: string;
  previousStatus: GameStatus;
  newStatus: GameStatus;
  previousRound: number;
  newRound: number;
  survivalBonusAwardedPlayers: number;
  sweep: SweepSummary;
}

export async function sweepGameExpirations(gameId: string): Promise<SweepSummary> {
  const admin = createSupabaseAdminClient();

  const { data: game } = await admin
    .from("game_sessions")
    .select("id, status")
    .eq("id", gameId)
    .maybeSingle();

  if (!game) {
    throw new AppError("Game not found.", 404);
  }

  const nowIso = new Date().toISOString();
  const status = game.status as GameStatus;

  let ignoredAssignmentsCount = 0;

  if (status === "active" || status === "final_round") {
    const [{ data: settingsRow }, { data: overdueAssignments }] = await Promise.all([
      admin
        .from("game_settings")
        .select("scoring_configuration")
        .eq("game_id", gameId)
        .maybeSingle(),
      admin
        .from("task_assignments")
        .select("id, task_id, recipient_id, deadline_at")
        .eq("status", "assigned")
        .lt("deadline_at", nowIso),
    ]);

    const scoring: ScoringConfiguration = {
      ...DEFAULT_SCORING,
      ...((settingsRow?.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
    };

    const { data: gameTasks } = await admin
      .from("tasks")
      .select("id, title, mandatory")
      .eq("game_id", gameId);

    const taskMap = new Map<string, { title: string; mandatory: boolean }>();
    (gameTasks ?? []).forEach((t) => taskMap.set(t.id, { title: t.title, mandatory: t.mandatory }));

    const candidates = (overdueAssignments ?? []).filter((a) => taskMap.has(a.task_id));

    for (const a of candidates) {
      const { data: locked } = await admin
        .from("task_assignments")
        .update({ status: "ignored", feedback_released_at: nowIso })
        .eq("id", a.id)
        .eq("status", "assigned")
        .select("id")
        .maybeSingle();

      if (!locked) continue;
      ignoredAssignmentsCount += 1;

      const taskMeta = taskMap.get(a.task_id);
      if (taskMeta?.mandatory && scoring.ignored_mandatory !== 0) {
        const { error: txErr } = await admin.from("balance_transactions").insert({
          game_id: gameId,
          player_id: a.recipient_id,
          amount: scoring.ignored_mandatory,
          transaction_type: "ignored_penalty",
          reason: `Missed mandatory mission: ${taskMeta.title}`,
          related_task_id: a.task_id,
          idempotency_key: `ignored_task:${gameId}:${a.id}`,
        });
        if (txErr && txErr.code !== "23505") {
          console.error("[Ignored Penalty Ledger Error]", txErr);
        }
      }
    }
  }

  const expiredInvestigationsCount = await expireOverdueInvestigations(gameId);
  await expireOverdueBribes(gameId);

  if (ignoredAssignmentsCount > 0) {
    await syncPublicBoardCounters(gameId);
  }

  return {
    gameId,
    ignoredAssignmentsCount,
    expiredInvestigationsCount,
    sweptAt: nowIso,
  };
}

export async function advanceGameRound(
  hostProfileId: string,
  gameId: string,
  opts?: { enterFinalRound?: boolean; finalizeGame?: boolean }
): Promise<AdvanceRoundResult> {
  const admin = createSupabaseAdminClient();

  const [{ data: game, error: gameErr }, { data: settings, error: settingsErr }] =
    await Promise.all([
      admin
        .from("game_sessions")
        .select(
          "id, status, current_round, total_duration_seconds, started_at, master_ends_at, round_ends_at, final_round_ends_at"
        )
        .eq("id", gameId)
        .maybeSingle(),
      admin
        .from("game_settings")
        .select("round_duration_seconds, final_round_duration_seconds, scoring_configuration")
        .eq("game_id", gameId)
        .maybeSingle(),
    ]);

  if (gameErr || !game) {
    console.error("[round-lifecycle] advanceGameRound game lookup failed", {
      gameId,
      gameErr: gameErr?.message ?? null,
      code: gameErr?.code ?? null,
      found: Boolean(game),
    });
    throw new AppError("Game not found.", 404);
  }
  const effectiveSettings = settings ?? {
    round_duration_seconds: 600,
    final_round_duration_seconds: 300,
    scoring_configuration: DEFAULT_SCORING,
  };

  const prevStatus = game.status as GameStatus;
  if (prevStatus !== "active" && prevStatus !== "final_round") {
    throw new AppError(
      `Cannot advance round while game is ${prevStatus}. Resume or start the game first.`,
      409
    );
  }

  const sweep = await sweepGameExpirations(gameId);

  const prevRound = game.current_round > 0 ? game.current_round : 1;
  const scoring: ScoringConfiguration = {
    ...DEFAULT_SCORING,
    ...((effectiveSettings.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
  };

  // Award round survival bonus to active scammers (idempotent per round)
  let survivalBonusAwardedPlayers = 0;
  if (scoring.scammer_survive_round > 0) {
    const { data: activeScammers } = await admin
      .from("game_players")
      .select("id")
      .eq("game_id", gameId)
      .eq("player_role", "scammer")
      .eq("status", "active");

    const scammerRows = activeScammers ?? [];
    if (scammerRows.length > 0) {
      const txRows = scammerRows.map((s) => ({
        game_id: gameId,
        player_id: s.id,
        amount: scoring.scammer_survive_round,
        transaction_type: "survival_bonus" as const,
        reason: `Survived Round ${prevRound} undetected`,
        idempotency_key: `survival_bonus:${gameId}:r${prevRound}:${s.id}`,
      }));

      const { data: insertedTxs, error: txErr } = await admin
        .from("balance_transactions")
        .upsert(txRows, { onConflict: "idempotency_key", ignoreDuplicates: true })
        .select("id");

      if (!txErr) {
        survivalBonusAwardedPlayers = (insertedTxs ?? []).length;
      }
    }
  }

  const now = new Date();
  const nowIso = now.toISOString();

  // Close current round record if present
  await admin
    .from("game_rounds")
    .update({ status: "closed", ended_at: nowIso })
    .eq("game_id", gameId)
    .eq("round_number", prevRound);

  let newStatus: GameStatus;
  let newRound: number;
  let roundEndsAt: string | null = null;
  let finalRoundEndsAt: string | null = game.final_round_ends_at;

  if (opts?.finalizeGame) {
    newStatus = "ended";
    newRound = prevRound;
    await Promise.all([
      admin
        .from("game_sessions")
        .update({
          status: "ended",
          ended_at: nowIso,
          round_ends_at: null,
          remaining_game_seconds: 0,
          remaining_round_seconds: 0,
        })
        .eq("id", gameId),
      applyEndGameBribeIntegrityPenalties(gameId),
    ]);
  } else if (opts?.enterFinalRound || prevStatus === "final_round") {
    newStatus = "final_round";
    newRound = prevRound + 1;
    const finalSecs = effectiveSettings.final_round_duration_seconds ?? 300;
    finalRoundEndsAt = new Date(now.getTime() + finalSecs * 1000).toISOString();
    roundEndsAt = finalRoundEndsAt;

    await Promise.all([
      admin
        .from("game_sessions")
        .update({
          status: "final_round",
          current_round: newRound,
          round_ends_at: roundEndsAt,
          final_round_ends_at: finalRoundEndsAt,
        })
        .eq("id", gameId),
      admin.from("game_rounds").upsert(
        {
          game_id: gameId,
          round_number: newRound,
          status: "active",
          is_final_round: true,
          started_at: nowIso,
          ends_at: finalRoundEndsAt,
        },
        { onConflict: "game_id,round_number" }
      ),
    ]);
  } else {
    newStatus = "active";
    newRound = prevRound + 1;
    const roundSecs = effectiveSettings.round_duration_seconds ?? 600;
    roundEndsAt = new Date(now.getTime() + roundSecs * 1000).toISOString();

    await Promise.all([
      admin
        .from("game_sessions")
        .update({
          status: "active",
          current_round: newRound,
          round_ends_at: roundEndsAt,
        })
        .eq("id", gameId),
      admin.from("game_rounds").upsert(
        {
          game_id: gameId,
          round_number: newRound,
          status: "active",
          is_final_round: false,
          started_at: nowIso,
          ends_at: roundEndsAt,
        },
        { onConflict: "game_id,round_number" }
      ),
    ]);
  }

  await Promise.all([
    syncPublicBoardCounters(gameId),
    ...(newStatus !== "ended" ? [syncDynamicImpostorClues(gameId, newRound)] : []),
    admin.from("game_audit_logs").insert({
      game_id: gameId,
      actor_profile_id: hostProfileId,
      event_type: newStatus === "ended" ? "game_finalized" : "round_advanced",
      event_data: {
        previous_status: prevStatus,
        new_status: newStatus,
        previous_round: prevRound,
        new_round: newRound,
        survival_bonus_players: survivalBonusAwardedPlayers,
        sweep,
      },
    }),
  ]);

  return {
    gameId,
    previousStatus: prevStatus,
    newStatus,
    previousRound: prevRound,
    newRound,
    survivalBonusAwardedPlayers,
    sweep,
  };
}