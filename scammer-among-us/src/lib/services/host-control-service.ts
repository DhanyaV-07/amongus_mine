import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import { getGameReadiness, getGameSettingsDetail } from "@/lib/services/host-settings-service";
import type { EndGameEarlyInput } from "@/lib/validations/host-phase3";
import type { GameStatus } from "@/types/game";

export interface LifecycleResult {
  gameId: string;
  status: GameStatus;
  currentRound: number;
  startedAt: string | null;
  pausedAt: string | null;
  endedAt: string | null;
  masterEndsAt: string | null;
  roundEndsAt: string | null;
  finalRoundEndsAt: string | null;
  remainingGameSeconds: number | null;
  remainingRoundSeconds: number | null;
}

export interface AuditLogEntry {
  id: string;
  gameId: string;
  actorProfileId: string | null;
  actorPlayerId: string | null;
  eventType: string;
  eventData: Record<string, unknown>;
  createdAt: string;
}

function secondsRemaining(targetIso: string | null, nowMs: number): number | null {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

function mapLifecycleRow(row: {
  id: string;
  status: GameStatus;
  current_round: number;
  started_at: string | null;
  paused_at: string | null;
  ended_at: string | null;
  master_ends_at: string | null;
  round_ends_at: string | null;
  final_round_ends_at: string | null;
  remaining_game_seconds: number | null;
  remaining_round_seconds: number | null;
}): LifecycleResult {
  return {
    gameId: row.id,
    status: row.status,
    currentRound: row.current_round,
    startedAt: row.started_at,
    pausedAt: row.paused_at,
    endedAt: row.ended_at,
    masterEndsAt: row.master_ends_at,
    roundEndsAt: row.round_ends_at,
    finalRoundEndsAt: row.final_round_ends_at,
    remainingGameSeconds: row.remaining_game_seconds,
    remainingRoundSeconds: row.remaining_round_seconds,
  };
}

async function notifyAllGamePlayers(
  gameId: string,
  notificationType: string,
  title: string,
  message: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { data: players } = await admin
    .from("game_players")
    .select("id")
    .eq("game_id", gameId);

  const playerIds = (players ?? []).map((p) => p.id);
  if (playerIds.length === 0) return;

  await admin.from("notifications").insert(
    playerIds.map((playerId) => ({
      game_id: gameId,
      recipient_id: playerId,
      notification_type: notificationType,
      title,
      message,
      metadata,
    }))
  );
}

export async function startGameSession(
  hostProfileId: string,
  gameId: string
): Promise<LifecycleResult> {
  const admin = createSupabaseAdminClient();
  const [settings, readiness] = await Promise.all([
    getGameSettingsDetail(gameId),
    getGameReadiness(gameId),
  ]);

  if (!readiness.canStart) {
    const failed = readiness.checks
      .filter((c) => c.severity === "blocker" && !c.passed)
      .map((c) => c.detail)
      .join(" ");
    throw new AppError(`Cannot start game yet: ${failed}`, 409);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const effectiveRoundSeconds = Math.min(
    settings.roundDurationSeconds,
    settings.totalDurationSeconds
  );
  const masterEndsAtIso = new Date(
    now.getTime() + settings.totalDurationSeconds * 1000
  ).toISOString();
  const roundEndsAtIso = new Date(
    now.getTime() + effectiveRoundSeconds * 1000
  ).toISOString();

  const { data: updated, error: updateError } = await admin
    .from("game_sessions")
    .update({
      status: "active",
      current_round: 1,
      started_at: nowIso,
      paused_at: null,
      ended_at: null,
      master_ends_at: masterEndsAtIso,
      round_ends_at: roundEndsAtIso,
      final_round_ends_at: null,
      remaining_game_seconds: null,
      remaining_round_seconds: null,
    })
    .eq("id", gameId)
    .eq("status", "lobby")
    .select(
      "id, status, current_round, started_at, paused_at, ended_at, master_ends_at, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds"
    )
    .maybeSingle();

  if (updateError) {
    if (updateError.code === "23505") {
      throw new AppError(
        "Another game session is already active, paused, or in final round.",
        409
      );
    }
    throw new AppError("Failed to start game session.", 500);
  }

  if (!updated) {
    throw new AppError("Game is no longer in Lobby status.", 409);
  }

  const { error: roundError } = await admin.from("game_rounds").upsert(
    {
      game_id: gameId,
      round_number: 1,
      status: "active",
      is_final_round: false,
      started_at: nowIso,
      ends_at: roundEndsAtIso,
      remaining_seconds_at_pause: null,
      ended_at: null,
    },
    { onConflict: "game_id,round_number" }
  );

  if (roundError) {
    // Roll back game status so we do not leave an active game without Round 1
    await admin
      .from("game_sessions")
      .update({
        status: "lobby",
        current_round: 0,
        started_at: null,
        master_ends_at: null,
        round_ends_at: null,
      })
      .eq("id", gameId);
    throw new AppError("Failed to initialize Round 1.", 500);
  }

  await Promise.all([
    syncPublicBoardCounters(gameId),
    notifyAllGamePlayers(
      gameId,
      "new_round",
      "Simulation Active — Round 1 Started",
      "The Game Master has launched the session. Open your terminal to review incoming missions.",
      { round_number: 1 }
    ),
    admin.from("game_audit_logs").insert({
      game_id: gameId,
      actor_profile_id: hostProfileId,
      event_type: "game_started",
      event_data: {
        round_number: 1,
        player_count: readiness.playerCount,
        master_ends_at: masterEndsAtIso,
        round_ends_at: roundEndsAtIso,
      },
    }),
  ]);

  return mapLifecycleRow(updated as Parameters<typeof mapLifecycleRow>[0]);
}

export async function pauseGameSession(
  hostProfileId: string,
  gameId: string
): Promise<LifecycleResult> {
  const admin = createSupabaseAdminClient();
  const current = await getGameSettingsDetail(gameId);

  if (current.status !== "active" && current.status !== "final_round") {
    throw new AppError(
      `Only an active or final-round game can be paused (current status: ${current.status}).`,
      409
    );
  }

  const pauseDate = new Date();
  const pauseMs = pauseDate.getTime();
  const pauseIso = pauseDate.toISOString();

  const remainingGameSeconds = secondsRemaining(current.masterEndsAt, pauseMs) ?? 0;
  const roundTargetIso =
    current.status === "final_round" && current.finalRoundEndsAt
      ? current.finalRoundEndsAt
      : current.roundEndsAt;
  const remainingRoundSeconds = secondsRemaining(roundTargetIso, pauseMs) ?? 0;

  const { data: updated, error: updateError } = await admin
    .from("game_sessions")
    .update({
      status: "paused",
      paused_at: pauseIso,
      remaining_game_seconds: remainingGameSeconds,
      remaining_round_seconds: remainingRoundSeconds,
    })
    .eq("id", gameId)
    .in("status", ["active", "final_round"])
    .select(
      "id, status, current_round, started_at, paused_at, ended_at, master_ends_at, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds"
    )
    .maybeSingle();

  if (updateError) {
    throw new AppError("Failed to pause game session.", 500);
  }
  if (!updated) {
    throw new AppError("Game state changed before pause completed.", 409);
  }

  // Freeze current active round
  if (current.currentRound > 0) {
    await admin
      .from("game_rounds")
      .update({
        status: "paused",
        remaining_seconds_at_pause: remainingRoundSeconds,
      })
      .eq("game_id", gameId)
      .eq("round_number", current.currentRound)
      .eq("status", "active");
  }

  // Freeze open task assignments for this game
  const { data: gameTasks } = await admin
    .from("tasks")
    .select("id")
    .eq("game_id", gameId);
  const taskIds = (gameTasks ?? []).map((t) => t.id);

  let frozenTaskCount = 0;
  if (taskIds.length > 0) {
    const { data: openAssignments } = await admin
      .from("task_assignments")
      .select("id, deadline_at")
      .in("task_id", taskIds)
      .eq("status", "assigned");

    const assignmentRows = openAssignments ?? [];
    frozenTaskCount = assignmentRows.length;
    await Promise.all(
      assignmentRows.map((a) =>
        admin
          .from("task_assignments")
          .update({
            remaining_seconds_at_pause: secondsRemaining(a.deadline_at, pauseMs) ?? 0,
          })
          .eq("id", a.id)
          .eq("status", "assigned")
      )
    );
  }

  // Freeze active investigations for this game
  const { data: activeInvestigations } = await admin
    .from("investigations")
    .select("id, deadline_at")
    .eq("game_id", gameId)
    .eq("status", "active");

  const invRows = activeInvestigations ?? [];
  await Promise.all(
    invRows.map((inv) =>
      admin
        .from("investigations")
        .update({
          remaining_seconds_at_pause: secondsRemaining(inv.deadline_at, pauseMs) ?? 0,
        })
        .eq("id", inv.id)
        .eq("status", "active")
    )
  );

  await Promise.all([
    syncPublicBoardCounters(gameId),
    notifyAllGamePlayers(
      gameId,
      "game_paused",
      "Simulation Paused",
      "All mission and investigation timers are frozen. No non-response penalties apply while paused."
    ),
    admin.from("game_audit_logs").insert({
      game_id: gameId,
      actor_profile_id: hostProfileId,
      event_type: "game_paused",
      event_data: {
        previous_status: current.status,
        remaining_game_seconds: remainingGameSeconds,
        remaining_round_seconds: remainingRoundSeconds,
        frozen_assignments: frozenTaskCount,
        frozen_investigations: invRows.length,
      },
    }),
  ]);

  return mapLifecycleRow(updated as Parameters<typeof mapLifecycleRow>[0]);
}

export async function resumeGameSession(
  hostProfileId: string,
  gameId: string
): Promise<LifecycleResult> {
  const admin = createSupabaseAdminClient();
  const current = await getGameSettingsDetail(gameId);

  if (current.status !== "paused") {
    throw new AppError(
      `Only a paused game can be resumed (current status: ${current.status}).`,
      409
    );
  }

  const { data: roundRow } = await admin
    .from("game_rounds")
    .select("id, is_final_round")
    .eq("game_id", gameId)
    .eq("round_number", current.currentRound)
    .maybeSingle();

  const targetStatus: GameStatus = roundRow?.is_final_round ? "final_round" : "active";
  const resumeDate = new Date();
  const resumeMs = resumeDate.getTime();

  const remGame = Math.max(0, current.remainingGameSeconds ?? 0);
  const remRound = Math.max(0, current.remainingRoundSeconds ?? 0);
  const newMasterEndsAt = new Date(resumeMs + remGame * 1000).toISOString();
  const newRoundEndsAt = new Date(resumeMs + remRound * 1000).toISOString();

  const sessionPatch: Record<string, unknown> = {
    status: targetStatus,
    paused_at: null,
    master_ends_at: newMasterEndsAt,
    remaining_game_seconds: null,
    remaining_round_seconds: null,
  };

  if (targetStatus === "final_round") {
    sessionPatch.final_round_ends_at = newRoundEndsAt;
  } else {
    sessionPatch.round_ends_at = newRoundEndsAt;
  }

  const { data: updated, error: updateError } = await admin
    .from("game_sessions")
    .update(sessionPatch)
    .eq("id", gameId)
    .eq("status", "paused")
    .select(
      "id, status, current_round, started_at, paused_at, ended_at, master_ends_at, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds"
    )
    .maybeSingle();

  if (updateError) {
    throw new AppError("Failed to resume game session.", 500);
  }
  if (!updated) {
    throw new AppError("Game state changed before resume completed.", 409);
  }

  if (roundRow?.id) {
    await admin
      .from("game_rounds")
      .update({
        status: "active",
        ends_at: newRoundEndsAt,
        remaining_seconds_at_pause: null,
      })
      .eq("id", roundRow.id);
  }

  // Restore task assignment deadlines from saved remaining seconds
  const { data: gameTasks } = await admin
    .from("tasks")
    .select("id")
    .eq("game_id", gameId);
  const taskIds = (gameTasks ?? []).map((t) => t.id);

  let resumedTaskCount = 0;
  if (taskIds.length > 0) {
    const { data: pausedAssignments } = await admin
      .from("task_assignments")
      .select("id, remaining_seconds_at_pause")
      .in("task_id", taskIds)
      .eq("status", "assigned")
      .not("remaining_seconds_at_pause", "is", null);

    const assignmentRows = pausedAssignments ?? [];
    resumedTaskCount = assignmentRows.length;
    await Promise.all(
      assignmentRows.map((a) =>
        admin
          .from("task_assignments")
          .update({
            deadline_at: new Date(
              resumeMs + Math.max(0, a.remaining_seconds_at_pause ?? 0) * 1000
            ).toISOString(),
            remaining_seconds_at_pause: null,
          })
          .eq("id", a.id)
          .eq("status", "assigned")
      )
    );
  }

  // Restore active investigation deadlines from saved remaining seconds
  const { data: pausedInvestigations } = await admin
    .from("investigations")
    .select("id, remaining_seconds_at_pause")
    .eq("game_id", gameId)
    .eq("status", "active")
    .not("remaining_seconds_at_pause", "is", null);

  const invRows = pausedInvestigations ?? [];
  await Promise.all(
    invRows.map((inv) =>
      admin
        .from("investigations")
        .update({
          deadline_at: new Date(
            resumeMs + Math.max(0, inv.remaining_seconds_at_pause ?? 0) * 1000
          ).toISOString(),
          remaining_seconds_at_pause: null,
        })
        .eq("id", inv.id)
        .eq("status", "active")
    )
  );

  await Promise.all([
    syncPublicBoardCounters(gameId),
    notifyAllGamePlayers(
      gameId,
      "game_resumed",
      "Simulation Resumed",
      "Timers have resumed from their remaining duration."
    ),
    admin.from("game_audit_logs").insert({
      game_id: gameId,
      actor_profile_id: hostProfileId,
      event_type: "game_resumed",
      event_data: {
        resumed_status: targetStatus,
        remaining_game_seconds: remGame,
        remaining_round_seconds: remRound,
        resumed_assignments: resumedTaskCount,
        resumed_investigations: invRows.length,
      },
    }),
  ]);

  return mapLifecycleRow(updated as Parameters<typeof mapLifecycleRow>[0]);
}

export async function endGameEarlySession(
  hostProfileId: string,
  gameId: string,
  input: EndGameEarlyInput
): Promise<LifecycleResult> {
  const admin = createSupabaseAdminClient();
  const current = await getGameSettingsDetail(gameId);

  if (
    current.status !== "active" &&
    current.status !== "paused" &&
    current.status !== "final_round"
  ) {
    throw new AppError(
      `Only a live or paused game can be ended early (current status: ${current.status}).`,
      409
    );
  }

  const endedAtIso = new Date().toISOString();

  const { data: updated, error: updateError } = await admin
    .from("game_sessions")
    .update({
      status: "ended_early",
      ended_at: endedAtIso,
      paused_at: null,
      remaining_game_seconds: 0,
      remaining_round_seconds: 0,
    })
    .eq("id", gameId)
    .in("status", ["active", "paused", "final_round"])
    .select(
      "id, status, current_round, started_at, paused_at, ended_at, master_ends_at, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds"
    )
    .maybeSingle();

  if (updateError) {
    throw new AppError("Failed to end game session early.", 500);
  }
  if (!updated) {
    throw new AppError("Game state changed before early-end completed.", 409);
  }

  // Close active/paused rounds and active tasks
  await Promise.all([
    admin
      .from("game_rounds")
      .update({
        status: "closed",
        ended_at: endedAtIso,
        remaining_seconds_at_pause: null,
      })
      .eq("game_id", gameId)
      .in("status", ["active", "paused"]),
    admin
      .from("tasks")
      .update({ status: "closed" })
      .eq("game_id", gameId)
      .eq("status", "active"),
  ]);

  // Handle pending reports & investigations per configured early_end_policy
  let closedInvestigations = 0;
  let expiredReports = 0;

  if (current.earlyEndPolicy === "close_pending_unresolved") {
    const [{ data: closedInvRows }, { data: expiredRepRows }] = await Promise.all([
      admin
        .from("investigations")
        .update({
          status: "expired",
          decision: "unresolved",
          decision_reason: `Closed due to Host early game end: ${input.reason}`,
          completed_at: endedAtIso,
          remaining_seconds_at_pause: null,
        })
        .eq("game_id", gameId)
        .eq("status", "active")
        .select("id"),
      admin
        .from("reports")
        .update({ status: "expired" })
        .eq("game_id", gameId)
        .in("status", ["open", "claimed"])
        .select("id"),
    ]);

    closedInvestigations = (closedInvRows ?? []).length;
    expiredReports = (expiredRepRows ?? []).length;
  } else {
    const { data: expiredRepRows } = await admin
      .from("reports")
      .update({ status: "expired" })
      .eq("game_id", gameId)
      .eq("status", "open")
      .select("id");
    expiredReports = (expiredRepRows ?? []).length;
  }

  await Promise.all([
    syncPublicBoardCounters(gameId),
    notifyAllGamePlayers(
      gameId,
      "game_ended",
      "Simulation Ended Early",
      "The Game Master has ended the session early. All balances and audit logs are preserved for final review."
    ),
    admin.from("game_audit_logs").insert({
      game_id: gameId,
      actor_profile_id: hostProfileId,
      event_type: "game_ended_early",
      event_data: {
        previous_status: current.status,
        reason: input.reason,
        early_end_policy: current.earlyEndPolicy,
        closed_investigations: closedInvestigations,
        expired_reports: expiredReports,
      },
    }),
  ]);

  return mapLifecycleRow(updated as Parameters<typeof mapLifecycleRow>[0]);
}

export async function listGameAuditLogs(
  gameId: string,
  limit: number,
  eventType?: string
): Promise<AuditLogEntry[]> {
  const admin = createSupabaseAdminClient();

  let query = admin
    .from("game_audit_logs")
    .select("id, game_id, actor_profile_id, actor_player_id, event_type, event_data, created_at")
    .eq("game_id", gameId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (eventType) {
    query = query.eq("event_type", eventType);
  }

  const { data, error } = await query;
  if (error) {
    throw new AppError("Failed to fetch audit logs.", 500);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    gameId: row.game_id,
    actorProfileId: row.actor_profile_id,
    actorPlayerId: row.actor_player_id,
    eventType: row.event_type,
    eventData: (row.event_data ?? {}) as Record<string, unknown>,
    createdAt: row.created_at,
  }));
}