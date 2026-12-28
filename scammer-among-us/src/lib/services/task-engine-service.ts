import "server-only";
import crypto from "crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { syncDynamicImpostorClues } from "@/lib/services/impostor-clue-service";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import type { AssignRoundTasksInput } from "@/lib/validations/tasks-phase4";
import type {
  GameStatus,
  PlayerRole,
  TaskCategory,
  TaskDistributionConfiguration,
} from "@/types/game";

export interface AssignRoundTasksResult {
  gameId: string;
  roundNumber: number;
  activePlayersCount: number;
  availableTasksCount: number;
  createdAssignmentsCount: number;
  alreadyAssignedCount: number;
  deadlineAt: string;
  perCategoryAssigned: Record<TaskCategory, number>;
}

interface ActiveTaskCandidate {
  id: string;
  category: TaskCategory;
}

function pickWeightedTasks(
  candidates: ActiveTaskCandidate[],
  maxCount: number,
  weights: Record<TaskCategory, number>
): ActiveTaskCandidate[] {
  if (candidates.length <= maxCount) {
    return candidates;
  }

  const pool = [...candidates];
  const chosen: ActiveTaskCandidate[] = [];

  while (chosen.length < maxCount && pool.length > 0) {
    const weightedPool = pool.map((item) => Math.max(0, weights[item.category] ?? 0));
    const totalWeight = weightedPool.reduce((sum, w) => sum + w, 0);

    let selectedIndex = 0;
    if (totalWeight <= 0) {
      selectedIndex = crypto.randomInt(0, pool.length);
    } else {
      let roll = crypto.randomInt(0, totalWeight);
      for (let i = 0; i < pool.length; i += 1) {
        roll -= weightedPool[i];
        if (roll < 0) {
          selectedIndex = i;
          break;
        }
      }
    }

    const [picked] = pool.splice(selectedIndex, 1);
    chosen.push(picked);
  }

  return chosen;
}

function pickEarliestDeadline(
  nowMs: number,
  requestedSeconds: number | undefined,
  roundEndsAtIso: string | null,
  masterEndsAtIso: string | null
): string {
  const candidates: number[] = [];

  if (requestedSeconds !== undefined) {
    candidates.push(nowMs + requestedSeconds * 1000);
  }
  if (roundEndsAtIso) {
    const ms = Date.parse(roundEndsAtIso);
    if (!Number.isNaN(ms)) candidates.push(ms);
  }
  if (masterEndsAtIso) {
    const ms = Date.parse(masterEndsAtIso);
    if (!Number.isNaN(ms)) candidates.push(ms);
  }

  const fallbackMs = nowMs + 600 * 1000;
  const chosenMs = candidates.length > 0 ? Math.min(...candidates) : fallbackMs;
  // Never create an already-expired assignment window
  const safeMs = Math.max(nowMs + 30 * 1000, chosenMs);
  return new Date(safeMs).toISOString();
}

export async function assignTasksForRound(
  hostProfileId: string,
  gameId: string,
  input: AssignRoundTasksInput
): Promise<AssignRoundTasksResult> {
  const admin = createSupabaseAdminClient();

  const [{ data: game, error: gameError }, { data: settings, error: settingsError }] =
    await Promise.all([
      admin
        .from("game_sessions")
        .select("id, status, current_round, master_ends_at, round_ends_at, final_round_ends_at")
        .eq("id", gameId)
        .maybeSingle(),
      admin
        .from("game_settings")
        .select("round_duration_seconds, task_distribution_configuration")
        .eq("game_id", gameId)
        .maybeSingle(),
    ]);

  if (gameError || !game) {
    throw new AppError("Game not found.", 404);
  }
  if (settingsError || !settings) {
    throw new AppError("Game settings record not found.", 404);
  }

  const status = game.status as GameStatus;
  if (status !== "active" && status !== "final_round") {
    throw new AppError(
      `Tasks can only be dispatched while a game is active or in final round (current status: ${status}).`,
      409
    );
  }

  const targetRound = input.roundNumber ?? (game.current_round > 0 ? game.current_round : 1);

  const [{ data: playersData, error: playersError }, { data: tasksData, error: tasksError }] =
    await Promise.all([
      admin
        .from("game_players")
        .select("id, player_role, status")
        .eq("game_id", gameId)
        .eq("status", "active"),
      admin
        .from("tasks")
        .select("id, status")
        .eq("game_id", gameId)
        .eq("round_number", targetRound)
        .eq("status", "active"),
    ]);

  if (playersError) {
    throw new AppError("Failed to fetch active players.", 500);
  }
  if (tasksError) {
    throw new AppError("Failed to fetch round tasks.", 500);
  }

  const activePlayers = playersData ?? [];
  if (activePlayers.length === 0) {
    throw new AppError("No active participants available to receive tasks.", 400);
  }

  const activeTaskIds = (tasksData ?? []).map((t) => t.id);
  if (activeTaskIds.length === 0) {
    throw new AppError(
      `No active tasks configured for Round ${targetRound}. Seed or activate tasks first.`,
      400
    );
  }

  const [{ data: answerKeys }, { data: existingAssignments }] = await Promise.all([
    admin
      .from("task_answer_keys")
      .select("task_id, task_category")
      .in("task_id", activeTaskIds),
    admin
      .from("task_assignments")
      .select("task_id, recipient_id")
      .in("task_id", activeTaskIds),
  ]);

  const categoryByTask = new Map<string, TaskCategory>();
  (answerKeys ?? []).forEach((k) => {
    categoryByTask.set(k.task_id, k.task_category as TaskCategory);
  });

  const existingPairSet = new Set<string>(
    (existingAssignments ?? []).map((a) => `${a.task_id}:${a.recipient_id}`)
  );

  const candidates: ActiveTaskCandidate[] = activeTaskIds.map((id) => ({
    id,
    category: categoryByTask.get(id) ?? "L3",
  }));

  const distribution = settings.task_distribution_configuration as TaskDistributionConfiguration;
  const maxPerPlayer = input.tasksPerPlayer ?? candidates.length;

  const nowMs = Date.now();
  const roundDurationMs = Math.max(60, settings.round_duration_seconds ?? 600) * 1000;
  const freshRoundEndIso = new Date(nowMs + roundDurationMs).toISOString();
  const roundEndIso =
    status === "final_round" && game.final_round_ends_at
      ? game.final_round_ends_at
      : game.round_ends_at && Date.parse(game.round_ends_at) > nowMs + Math.min(180_000, roundDurationMs / 2)
        ? game.round_ends_at
        : freshRoundEndIso;
  const deadlineAt = pickEarliestDeadline(
    nowMs,
    input.deadlineSeconds,
    roundEndIso,
    game.master_ends_at
  );

  // If the round clock was nearly expired/stale when dispatching, refresh it to match the new deadline
  if (
    status === "active" &&
    targetRound === game.current_round &&
    (!game.round_ends_at || Date.parse(deadlineAt) > Date.parse(game.round_ends_at))
  ) {
    await Promise.all([
      admin
        .from("game_sessions")
        .update({ round_ends_at: deadlineAt })
        .eq("id", gameId),
      admin
        .from("game_rounds")
        .update({ ends_at: deadlineAt })
        .eq("game_id", gameId)
        .eq("round_number", targetRound),
      syncPublicBoardCounters(gameId),
    ]);
  }

  await syncDynamicImpostorClues(gameId, targetRound);

  const inserts: {
    task_id: string;
    recipient_id: string;
    deadline_at: string;
    status: "assigned";
  }[] = [];
  const notifiedPlayerIds = new Set<string>();
  const perCategoryAssigned: Record<TaskCategory, number> = {
    L1: 0,
    L2: 0,
    L3: 0,
    L4: 0,
  };
  let alreadyAssignedCount = 0;

  for (const player of activePlayers) {
    const role = player.player_role as PlayerRole;
    const roleWeights = distribution[role] ?? { L1: 40, L2: 20, L3: 20, L4: 20 };

    const alreadyAssignedForPlayer = candidates.filter((c) =>
      existingPairSet.has(`${c.id}:${player.id}`)
    ).length;
    alreadyAssignedCount += alreadyAssignedForPlayer;

    const remainingSlots = Math.max(0, maxPerPlayer - alreadyAssignedForPlayer);
    if (remainingSlots === 0) continue;

    const unassigned = candidates.filter((c) => !existingPairSet.has(`${c.id}:${player.id}`));
    const selected = pickWeightedTasks(unassigned, remainingSlots, roleWeights);

    for (const task of selected) {
      inserts.push({
        task_id: task.id,
        recipient_id: player.id,
        deadline_at: deadlineAt,
        status: "assigned",
      });
      perCategoryAssigned[task.category] += 1;
      notifiedPlayerIds.add(player.id);
      existingPairSet.add(`${task.id}:${player.id}`);
    }
  }

  let createdAssignmentsCount = 0;
  if (inserts.length > 0) {
    const { data: createdRows, error: insertError } = await admin
      .from("task_assignments")
      .upsert(inserts, { onConflict: "task_id,recipient_id", ignoreDuplicates: true })
      .select("id");

    if (insertError) {
      throw new AppError("Failed to create task assignments.", 500);
    }

    createdAssignmentsCount = (createdRows ?? []).length;

    if (notifiedPlayerIds.size > 0 && createdAssignmentsCount > 0) {
      await admin.from("notifications").insert(
        Array.from(notifiedPlayerIds).map((recipientId) => ({
          game_id: gameId,
          recipient_id: recipientId,
          notification_type: "task_assigned",
          title: `Round ${targetRound} Missions Ready`,
          message:
            "New missions have arrived in your terminal. Use Verify to inspect evidence before submitting.",
          metadata: { round_number: targetRound },
        }))
      );
    }
  }

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "tasks_assigned",
    event_data: {
      round_number: targetRound,
      active_players: activePlayers.length,
      available_tasks: candidates.length,
      created_assignments: createdAssignmentsCount,
      already_assigned: alreadyAssignedCount,
      deadline_at: deadlineAt,
      per_category: perCategoryAssigned,
    },
  });

  return {
    gameId,
    roundNumber: targetRound,
    activePlayersCount: activePlayers.length,
    availableTasksCount: candidates.length,
    createdAssignmentsCount,
    alreadyAssignedCount,
    deadlineAt,
    perCategoryAssigned,
  };
}