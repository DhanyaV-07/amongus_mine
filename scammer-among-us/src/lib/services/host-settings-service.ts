import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import type { UpdateGameSettingsInput } from "@/lib/validations/host-phase3";
import type {
  BribeTierConfiguration,
  GameStatus,
  ScoringConfiguration,
  TargetConfiguration,
  TaskDistributionConfiguration,
} from "@/types/game";

export type EarlyEndPolicy = "close_pending_unresolved" | "grace_period";

export interface GameSettingsDetail {
  gameId: string;
  gameName: string;
  status: GameStatus;
  currentRound: number;
  totalDurationSeconds: number;
  roundDurationSeconds: number;
  finalRoundDurationSeconds: number;
  startingBalance: number;
  investigationDurationSeconds: number;
  initialScammerCount: number;
  securityManagerCount: number;
  maxMissionCreditsPerRound: number;
  conversionTargetRoundingStep: number;
  allowBribeDebt: boolean;
  earlyEndPolicy: EarlyEndPolicy;
  bribeTiers: BribeTierConfiguration;
  targetConfiguration: TargetConfiguration;
  scoringConfiguration: ScoringConfiguration;
  taskDistributionConfiguration: TaskDistributionConfiguration;
  updatedAt: string;
  startedAt: string | null;
  pausedAt: string | null;
  endedAt: string | null;
  masterEndsAt: string | null;
  roundEndsAt: string | null;
  finalRoundEndsAt: string | null;
  remainingGameSeconds: number | null;
  remainingRoundSeconds: number | null;
}

export interface ReadinessCheckItem {
  id: string;
  label: string;
  passed: boolean;
  severity: "blocker" | "warning";
  detail: string;
}

export interface GameReadinessReport {
  gameId: string;
  canStart: boolean;
  playerCount: number;
  roleCounts: {
    crew_member: number;
    scammer: number;
    security_manager: number;
  };
  activeTaskCount: number;
  evidenceCount: number;
  missingEvidenceTaskIds: string[];
  checks: ReadinessCheckItem[];
}

interface RawGameSettingsRow {
  game_id: string;
  total_duration_seconds: number;
  round_duration_seconds: number;
  final_round_duration_seconds: number;
  starting_balance: number;
  investigation_duration_seconds: number;
  initial_scammer_count: number;
  security_manager_count: number;
  max_mission_credits_per_round: number;
  conversion_target_rounding_step: number;
  allow_bribe_debt: boolean;
  early_end_policy: EarlyEndPolicy;
  bribe_tiers: BribeTierConfiguration;
  target_configuration: TargetConfiguration;
  scoring_configuration: ScoringConfiguration;
  task_distribution_configuration: TaskDistributionConfiguration;
  updated_at: string;
}

interface RawGameSessionRow {
  id: string;
  game_name: string;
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
}

function mapSettingsDetail(
  game: RawGameSessionRow,
  settings: RawGameSettingsRow
): GameSettingsDetail {
  return {
    gameId: game.id,
    gameName: game.game_name,
    status: game.status,
    currentRound: game.current_round,
    totalDurationSeconds: settings.total_duration_seconds,
    roundDurationSeconds: settings.round_duration_seconds,
    finalRoundDurationSeconds: settings.final_round_duration_seconds,
    startingBalance: settings.starting_balance,
    investigationDurationSeconds: settings.investigation_duration_seconds,
    initialScammerCount: settings.initial_scammer_count,
    securityManagerCount: settings.security_manager_count,
    maxMissionCreditsPerRound: settings.max_mission_credits_per_round,
    conversionTargetRoundingStep: settings.conversion_target_rounding_step,
    allowBribeDebt: settings.allow_bribe_debt,
    earlyEndPolicy: settings.early_end_policy,
    bribeTiers: settings.bribe_tiers,
    targetConfiguration: settings.target_configuration,
    scoringConfiguration: settings.scoring_configuration,
    taskDistributionConfiguration: settings.task_distribution_configuration,
    updatedAt: settings.updated_at,
    startedAt: game.started_at,
    pausedAt: game.paused_at,
    endedAt: game.ended_at,
    masterEndsAt: game.master_ends_at,
    roundEndsAt: game.round_ends_at,
    finalRoundEndsAt: game.final_round_ends_at,
    remainingGameSeconds: game.remaining_game_seconds,
    remainingRoundSeconds: game.remaining_round_seconds,
  };
}

export async function getGameSettingsDetail(gameId: string): Promise<GameSettingsDetail> {
  const admin = createSupabaseAdminClient();

  const [{ data: gameData, error: gameError }, { data: settingsData, error: settingsError }] =
    await Promise.all([
      admin
        .from("game_sessions")
        .select(
          "id, game_name, status, current_round, started_at, paused_at, ended_at, master_ends_at, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds"
        )
        .eq("id", gameId)
        .maybeSingle(),
      admin
        .from("game_settings")
        .select(
          "game_id, total_duration_seconds, round_duration_seconds, final_round_duration_seconds, starting_balance, investigation_duration_seconds, initial_scammer_count, security_manager_count, max_mission_credits_per_round, conversion_target_rounding_step, allow_bribe_debt, early_end_policy, bribe_tiers, target_configuration, scoring_configuration, task_distribution_configuration, updated_at"
        )
        .eq("game_id", gameId)
        .maybeSingle(),
    ]);

  if (gameError || !gameData) {
    throw new AppError("Game not found.", 404);
  }
  if (settingsError || !settingsData) {
    throw new AppError("Game settings record not found.", 404);
  }

  return mapSettingsDetail(
    gameData as RawGameSessionRow,
    settingsData as RawGameSettingsRow
  );
}

export async function getGameReadiness(gameId: string): Promise<GameReadinessReport> {
  const admin = createSupabaseAdminClient();

  const [
    { data: gameData, error: gameError },
    { data: settingsData, error: settingsError },
    { data: playersData },
    { data: otherLiveGames },
    { data: tasksData },
    { data: evidenceData },
  ] = await Promise.all([
    admin.from("game_sessions").select("id, status").eq("id", gameId).maybeSingle(),
    admin
      .from("game_settings")
      .select(
        "total_duration_seconds, round_duration_seconds, final_round_duration_seconds, initial_scammer_count, security_manager_count"
      )
      .eq("game_id", gameId)
      .maybeSingle(),
    admin
      .from("game_players")
      .select("player_role, status")
      .eq("game_id", gameId)
      .eq("status", "active"),
    admin
      .from("game_sessions")
      .select("id, game_name, status")
      .neq("id", gameId)
      .in("status", ["active", "paused", "final_round"]),
    admin
      .from("tasks")
      .select("id, status")
      .eq("game_id", gameId)
      .eq("status", "active"),
    admin.from("evidence_records").select("id").eq("game_id", gameId),
  ]);

  if (gameError || !gameData) {
    throw new AppError("Game not found.", 404);
  }
  if (settingsError || !settingsData) {
    throw new AppError("Game settings record not found.", 404);
  }

  const players = playersData ?? [];
  const roleCounts = {
    crew_member: players.filter((p) => p.player_role === "crew_member").length,
    scammer: players.filter((p) => p.player_role === "scammer").length,
    security_manager: players.filter((p) => p.player_role === "security_manager").length,
  };

  const activeTasks = tasksData ?? [];
  const activeTaskIds = activeTasks.map((t) => t.id);
  const evidenceCount = (evidenceData ?? []).length;

  let missingEvidenceTaskIds: string[] = [];
  if (activeTaskIds.length > 0) {
    const [{ data: answerKeys }, { data: taskLinks }] = await Promise.all([
      admin
        .from("task_answer_keys")
        .select("task_id, task_category")
        .in("task_id", activeTaskIds),
      admin.from("task_evidence").select("task_id").in("task_id", activeTaskIds),
    ]);

    const linkedTaskSet = new Set((taskLinks ?? []).map((row) => row.task_id));
    missingEvidenceTaskIds = (answerKeys ?? [])
      .filter((key) => (key.task_category === "L1" || key.task_category === "L2") && !linkedTaskSet.has(key.task_id))
      .map((key) => key.task_id);
  }

  const hasOtherLive = (otherLiveGames ?? []).length > 0;
  const durationsValid =
    settingsData.round_duration_seconds <= settingsData.total_duration_seconds &&
    settingsData.final_round_duration_seconds <= settingsData.total_duration_seconds;

  const rolesMatchConfig =
    roleCounts.scammer === settingsData.initial_scammer_count &&
    roleCounts.security_manager === settingsData.security_manager_count &&
    roleCounts.crew_member >= 1;

  const checks: ReadinessCheckItem[] = [
    {
      id: "lobby_status",
      label: "Game is in Lobby status",
      passed: gameData.status === "lobby",
      severity: "blocker",
      detail:
        gameData.status === "lobby"
          ? "Ready to launch."
          : `Current status is ${gameData.status.replaceAll("_", " ")}.`,
    },
    {
      id: "single_active_game",
      label: "No other live game running",
      passed: !hasOtherLive,
      severity: "blocker",
      detail: hasOtherLive
        ? "Another game session is currently active, paused, or in final round."
        : "Slot is free to launch.",
    },
    {
      id: "min_roster",
      label: "Minimum 3 active participants enrolled",
      passed: players.length >= 3,
      severity: "blocker",
      detail: `${players.length} active participant(s) enrolled.`,
    },
    {
      id: "role_distribution",
      label: "Assigned roles match configured counts",
      passed: rolesMatchConfig,
      severity: "blocker",
      detail: `Assigned ${roleCounts.scammer}/${settingsData.initial_scammer_count} Impostor(s), ${roleCounts.security_manager}/${settingsData.security_manager_count} Security Officer(s), ${roleCounts.crew_member} Crew.`,
    },
    {
      id: "duration_config",
      label: "Round and final-round timers fit total duration",
      passed: durationsValid,
      severity: "blocker",
      detail: durationsValid
        ? `Total ${Math.round(settingsData.total_duration_seconds / 60)}m · Round ${Math.round(settingsData.round_duration_seconds / 60)}m · Final ${Math.round(settingsData.final_round_duration_seconds / 60)}m.`
        : "Round duration or final-round duration exceeds total game duration.",
    },
    {
      id: "task_pool",
      label: "At least 1 active task in the pool",
      passed: activeTasks.length >= 1,
      severity: "blocker",
      detail: `${activeTasks.length} active task(s) configured.`,
    },
    {
      id: "fairness_gate",
      label: "All active L1/L2 tasks link supporting evidence",
      passed: missingEvidenceTaskIds.length === 0,
      severity: "blocker",
      detail:
        missingEvidenceTaskIds.length === 0
          ? "Fairness gate passed."
          : `${missingEvidenceTaskIds.length} active L1/L2 task(s) lack linked evidence records.`,
    },
    {
      id: "recommended_size",
      label: "Event scale check (30–50 players recommended)",
      passed: players.length >= 30 && players.length <= 50,
      severity: "warning",
      detail:
        players.length >= 30 && players.length <= 50
          ? `${players.length} players is within the target live-event range.`
          : `${players.length} players enrolled (smaller test lobbies are allowed to start).`,
    },
  ];

  const canStart = checks.filter((c) => c.severity === "blocker").every((c) => c.passed);

  return {
    gameId,
    canStart,
    playerCount: players.length,
    roleCounts,
    activeTaskCount: activeTasks.length,
    evidenceCount,
    missingEvidenceTaskIds,
    checks,
  };
}

export async function updateGameSettings(
  hostProfileId: string,
  gameId: string,
  input: UpdateGameSettingsInput
): Promise<{ settings: GameSettingsDetail; readiness: GameReadinessReport }> {
  const admin = createSupabaseAdminClient();
  const current = await getGameSettingsDetail(gameId);

  if (current.status !== "lobby") {
    throw new AppError("Game settings are locked after the game leaves Lobby.", 409);
  }

  const nextTotal = input.totalDurationSeconds ?? current.totalDurationSeconds;
  const nextRound = input.roundDurationSeconds ?? current.roundDurationSeconds;
  const nextFinalRound = input.finalRoundDurationSeconds ?? current.finalRoundDurationSeconds;

  if (nextRound > nextTotal) {
    throw new AppError("Round duration cannot exceed total game duration.", 400);
  }
  if (nextFinalRound > nextTotal) {
    throw new AppError("Final-round duration cannot exceed total game duration.", 400);
  }

  const { count: enrolledCount } = await admin
    .from("game_players")
    .select("id", { count: "exact", head: true })
    .eq("game_id", gameId);

  if (
    input.startingBalance !== undefined &&
    input.startingBalance !== current.startingBalance &&
    (enrolledCount ?? 0) > 0
  ) {
    throw new AppError(
      "Starting balance cannot be changed after participants are enrolled because starting ledger transactions are immutable.",
      409
    );
  }

  const nextScammerCount = input.initialScammerCount ?? current.initialScammerCount;
  const nextManagerCount = input.securityManagerCount ?? current.securityManagerCount;

  if ((enrolledCount ?? 0) > 0 && nextScammerCount + nextManagerCount >= (enrolledCount ?? 0)) {
    throw new AppError(
      `Configured Impostors (${nextScammerCount}) + Security Officers (${nextManagerCount}) must be fewer than enrolled players (${enrolledCount}).`,
      400
    );
  }

  const settingsPatch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (input.totalDurationSeconds !== undefined) {
    settingsPatch.total_duration_seconds = input.totalDurationSeconds;
  }
  if (input.roundDurationSeconds !== undefined) {
    settingsPatch.round_duration_seconds = input.roundDurationSeconds;
  }
  if (input.finalRoundDurationSeconds !== undefined) {
    settingsPatch.final_round_duration_seconds = input.finalRoundDurationSeconds;
  }
  if (input.startingBalance !== undefined) {
    settingsPatch.starting_balance = input.startingBalance;
  }
  if (input.investigationDurationSeconds !== undefined) {
    settingsPatch.investigation_duration_seconds = input.investigationDurationSeconds;
  }
  if (input.initialScammerCount !== undefined) {
    settingsPatch.initial_scammer_count = input.initialScammerCount;
  }
  if (input.securityManagerCount !== undefined) {
    settingsPatch.security_manager_count = input.securityManagerCount;
  }
  if (input.maxMissionCreditsPerRound !== undefined) {
    settingsPatch.max_mission_credits_per_round = input.maxMissionCreditsPerRound;
  }
  if (input.conversionTargetRoundingStep !== undefined) {
    settingsPatch.conversion_target_rounding_step = input.conversionTargetRoundingStep;
  }
  if (input.allowBribeDebt !== undefined) {
    settingsPatch.allow_bribe_debt = input.allowBribeDebt;
  }
  if (input.earlyEndPolicy !== undefined) {
    settingsPatch.early_end_policy = input.earlyEndPolicy;
  }
  if (input.bribeTiers !== undefined) {
    settingsPatch.bribe_tiers = input.bribeTiers;
  }
  if (input.targetConfiguration !== undefined) {
    settingsPatch.target_configuration = input.targetConfiguration;
  }
  if (input.scoringConfiguration !== undefined) {
    settingsPatch.scoring_configuration = input.scoringConfiguration;
  }
  if (input.taskDistributionConfiguration !== undefined) {
    settingsPatch.task_distribution_configuration = input.taskDistributionConfiguration;
  }

  const { error: updateSettingsError } = await admin
    .from("game_settings")
    .update(settingsPatch)
    .eq("game_id", gameId);

  if (updateSettingsError) {
    throw new AppError("Failed to save game settings.", 500);
  }

  if (input.gameName !== undefined && input.gameName !== current.gameName) {
    const { error: updateNameError } = await admin
      .from("game_sessions")
      .update({ game_name: input.gameName })
      .eq("id", gameId)
      .eq("status", "lobby");

    if (updateNameError) {
      throw new AppError("Failed to update game name.", 500);
    }
  }

  // Keep lobby players' assigned targets synced if target configuration changed
  if (input.targetConfiguration !== undefined) {
    const targets = input.targetConfiguration;
    await Promise.all([
      admin
        .from("game_players")
        .update({ target_balance: targets.crew_member })
        .eq("game_id", gameId)
        .eq("player_role", "crew_member"),
      admin
        .from("game_players")
        .update({ target_balance: targets.scammer })
        .eq("game_id", gameId)
        .eq("player_role", "scammer"),
      admin
        .from("game_players")
        .update({ target_balance: targets.security_manager })
        .eq("game_id", gameId)
        .eq("player_role", "security_manager"),
    ]);
  }

  await syncPublicBoardCounters(gameId);

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "settings_updated",
    event_data: {
      updated_fields: Object.keys(input),
    },
  });

  const [settings, readiness] = await Promise.all([
    getGameSettingsDetail(gameId),
    getGameReadiness(gameId),
  ]);

  return { settings, readiness };
}