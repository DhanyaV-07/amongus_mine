import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import {
  buildParticipantAuthEmail,
  generateTemporaryPasscode,
  normalizeIdentifier,
  pickRandomAnonymousPlayerId,
  shuffleInPlace,
} from "@/lib/auth/identifier";
import {
  DEFAULT_BRIBE_TIERS,
  DEFAULT_GAME_CONFIG,
  DEFAULT_SCORING,
  DEFAULT_TASK_DISTRIBUTION,
} from "@/constants/game-defaults";
import type {
  CreateGameInput,
  RoleAssignmentInput,
  RosterEntryInput,
} from "@/lib/validations/host";
import type { GameStatus, PlayerRole, PlayerStatus, TargetConfiguration } from "@/types/game";

export interface HostGameSummary {
  id: string;
  gameName: string;
  status: GameStatus;
  currentRound: number;
  createdAt: string;
  playerCount: number;
  initialScammerCount: number;
  securityManagerCount: number;
  startingBalance: number;
  targets: TargetConfiguration;
}

export interface HostRosterPlayer {
  id: string;
  profileId: string;
  participantIdentifier: string;
  displayName: string;
  anonymousPlayerId: string;
  initialRole: PlayerRole;
  playerRole: PlayerRole;
  status: PlayerStatus;
  targetBalance: number;
  currentBalance: number;
  reportUsed: boolean;
  joinedAt: string;
}

export interface HostGameDetail {
  game: HostGameSummary;
  players: HostRosterPlayer[];
}

export interface ImportResultItem {
  participantIdentifier: string;
  displayName: string;
  anonymousPlayerId: string | null;
  outcome: "created" | "enrolled_existing" | "already_enrolled" | "skipped_error";
  temporaryPasscode: string | null;
  message: string;
}

interface GameSettingsRow {
  game_id: string;
  starting_balance: number;
  initial_scammer_count: number;
  security_manager_count: number;
  target_configuration: TargetConfiguration;
}

interface GameSessionRow {
  id: string;
  game_name: string;
  status: GameStatus;
  current_round: number;
  created_at: string;
}

interface GamePlayerDetailRow {
  id: string;
  profile_id: string;
  initial_role: PlayerRole;
  player_role: PlayerRole;
  status: PlayerStatus;
  target_balance: number;
  report_used: boolean;
  joined_at: string;
  profiles:
    | {
        participant_identifier: string;
        display_name: string;
        anonymous_player_id: string;
      }
    | {
        participant_identifier: string;
        display_name: string;
        anonymous_player_id: string;
      }[]
    | null;
}

export async function syncPublicBoardCounters(gameId: string): Promise<void> {
  const admin = createSupabaseAdminClient();

  const { data: game } = await admin
    .from("game_sessions")
    .select("id, game_name, status, current_round, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds")
    .eq("id", gameId)
    .maybeSingle();

  if (!game) return;

  const { data: players } = await admin
    .from("game_players")
    .select("player_role, status")
    .eq("game_id", gameId);

  const playerRows = players ?? [];
  const activeParticipantCount = playerRows.filter((p) => p.status !== "neutralised").length;
  const neutralisedCount = playerRows.filter((p) => p.status === "neutralised").length;

  // Hide active scammer count while in lobby so pre-game board doesn't leak setup early
  const activeScammerCount =
    game.status === "lobby"
      ? 0
      : playerRows.filter((p) => p.player_role === "scammer" && p.status !== "neutralised").length;

  const { data: txs } = await admin
    .from("balance_transactions")
    .select("amount, transaction_type")
    .eq("game_id", gameId);

  const aggregateCreditVolume = (txs ?? [])
    .filter((tx) => tx.transaction_type !== "starting_balance")
    .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);

  await admin.from("public_board_state").upsert(
    {
      game_id: game.id,
      game_name: game.game_name,
      status: game.status,
      current_round: game.current_round,
      round_ends_at: game.round_ends_at,
      final_round_ends_at: game.final_round_ends_at,
      remaining_game_seconds: game.remaining_game_seconds,
      remaining_round_seconds: game.remaining_round_seconds,
      active_participant_count: activeParticipantCount,
      active_scammer_count: activeScammerCount,
      neutralised_count: neutralisedCount,
      aggregate_credit_volume: aggregateCreditVolume,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "game_id" }
  );
}

export async function listHostGames(): Promise<HostGameSummary[]> {
  const admin = createSupabaseAdminClient();

  const { data: games, error: gamesError } = await admin
    .from("game_sessions")
    .select("id, game_name, status, current_round, created_at")
    .order("created_at", { ascending: false });

  if (gamesError) {
    throw new AppError("Failed to load games.", 500);
  }

  const gameRows = (games ?? []) as GameSessionRow[];
  if (gameRows.length === 0) return [];

  const gameIds = gameRows.map((g) => g.id);

  const [{ data: settingsRows }, { data: playerRows }] = await Promise.all([
    admin
      .from("game_settings")
      .select("game_id, starting_balance, initial_scammer_count, security_manager_count, target_configuration")
      .in("game_id", gameIds),
    admin.from("game_players").select("game_id").in("game_id", gameIds),
  ]);

  const settingsByGame = new Map<string, GameSettingsRow>();
  ((settingsRows ?? []) as GameSettingsRow[]).forEach((row) => {
    settingsByGame.set(row.game_id, row);
  });

  const countByGame = new Map<string, number>();
  (playerRows ?? []).forEach((row) => {
    countByGame.set(row.game_id, (countByGame.get(row.game_id) ?? 0) + 1);
  });

  return gameRows.map((game) => {
    const settings = settingsByGame.get(game.id);
    return {
      id: game.id,
      gameName: game.game_name,
      status: game.status,
      currentRound: game.current_round,
      createdAt: game.created_at,
      playerCount: countByGame.get(game.id) ?? 0,
      initialScammerCount: settings?.initial_scammer_count ?? 3,
      securityManagerCount: settings?.security_manager_count ?? 3,
      startingBalance: settings?.starting_balance ?? DEFAULT_GAME_CONFIG.startingBalance,
      targets: settings?.target_configuration ?? {
        crew_member: 1600,
        scammer: 1800,
        security_manager: 1600,
      },
    };
  });
}

export async function createLobbyGame(
  hostProfileId: string,
  input: CreateGameInput
): Promise<HostGameSummary> {
  const admin = createSupabaseAdminClient();

  const { data: createdGame, error: gameError } = await admin
    .from("game_sessions")
    .insert({
      game_name: input.gameName,
      status: "lobby",
      current_round: 0,
      created_by: hostProfileId,
    })
    .select("id, game_name, status, current_round, created_at")
    .single();

  if (gameError || !createdGame) {
    throw new AppError("Could not create lobby game.", 500);
  }

  const targets: TargetConfiguration = {
    crew_member: input.crewTarget,
    scammer: input.scammerTarget,
    security_manager: input.securityManagerTarget,
  };

  const { error: settingsError } = await admin.from("game_settings").insert({
    game_id: createdGame.id,
    total_duration_seconds: input.totalDurationMinutes * 60,
    round_duration_seconds: input.roundDurationMinutes * 60,
    final_round_duration_seconds: input.finalRoundDurationMinutes * 60,
    investigation_duration_seconds: input.investigationDurationSeconds,
    starting_balance: input.startingBalance,
    initial_scammer_count: input.initialScammerCount,
    security_manager_count: input.securityManagerCount,
    max_mission_credits_per_round: DEFAULT_GAME_CONFIG.maxMissionCreditsPerRound,
    conversion_target_rounding_step: DEFAULT_GAME_CONFIG.conversionTargetRoundingStep,
    allow_bribe_debt: DEFAULT_GAME_CONFIG.allowBribeDebt,
    bribe_tiers: DEFAULT_BRIBE_TIERS,
    target_configuration: targets,
    scoring_configuration: DEFAULT_SCORING,
    task_distribution_configuration: DEFAULT_TASK_DISTRIBUTION,
  });

  if (settingsError) {
    await admin.from("game_sessions").delete().eq("id", createdGame.id);
    throw new AppError("Failed to initialize game settings.", 500);
  }

  await syncPublicBoardCounters(createdGame.id);

  await admin.from("game_audit_logs").insert({
    game_id: createdGame.id,
    actor_profile_id: hostProfileId,
    event_type: "game_created",
    event_data: {
      game_name: input.gameName,
      starting_balance: input.startingBalance,
      initial_scammer_count: input.initialScammerCount,
      security_manager_count: input.securityManagerCount,
    },
  });

  return {
    id: createdGame.id,
    gameName: createdGame.game_name,
    status: createdGame.status as GameStatus,
    currentRound: createdGame.current_round,
    createdAt: createdGame.created_at,
    playerCount: 0,
    initialScammerCount: input.initialScammerCount,
    securityManagerCount: input.securityManagerCount,
    startingBalance: input.startingBalance,
    targets,
  };
}

export async function getHostGameDetail(gameId: string): Promise<HostGameDetail> {
  const admin = createSupabaseAdminClient();

  const { data: gameData, error: gameError } = await admin
    .from("game_sessions")
    .select("id, game_name, status, current_round, created_at")
    .eq("id", gameId)
    .maybeSingle();

  if (gameError || !gameData) {
    throw new AppError("Game not found.", 404);
  }

  const gameRow = gameData as GameSessionRow;

  const [{ data: settingsData }, { data: playerRows, error: playersError }, { data: balanceRows }] =
    await Promise.all([
      admin
        .from("game_settings")
        .select("game_id, starting_balance, initial_scammer_count, security_manager_count, target_configuration")
        .eq("game_id", gameId)
        .maybeSingle(),
      admin
        .from("game_players")
        .select(
          "id, profile_id, initial_role, player_role, status, target_balance, report_used, joined_at, profiles(participant_identifier, display_name, anonymous_player_id)"
        )
        .eq("game_id", gameId)
        .order("joined_at", { ascending: true }),
      admin
        .from("player_balances")
        .select("player_id, current_balance")
        .eq("game_id", gameId),
    ]);

  if (playersError) {
    throw new AppError("Failed to fetch roster.", 500);
  }

  const balanceByPlayer = new Map<string, number>();
  (balanceRows ?? []).forEach((b) => {
    balanceByPlayer.set(b.player_id, b.current_balance);
  });

  const players: HostRosterPlayer[] = ((playerRows ?? []) as unknown as GamePlayerDetailRow[]).map(
    (row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {
        id: row.id,
        profileId: row.profile_id,
        participantIdentifier: profile?.participant_identifier ?? "UNKNOWN",
        displayName: profile?.display_name ?? "Unknown",
        anonymousPlayerId: profile?.anonymous_player_id ?? "UNKNOWN",
        initialRole: row.initial_role,
        playerRole: row.player_role,
        status: row.status,
        targetBalance: row.target_balance,
        currentBalance: balanceByPlayer.get(row.id) ?? 0,
        reportUsed: row.report_used,
        joinedAt: row.joined_at,
      };
    }
  );

  const settings = settingsData as GameSettingsRow | null;

  return {
    game: {
      id: gameRow.id,
      gameName: gameRow.game_name,
      status: gameRow.status,
      currentRound: gameRow.current_round,
      createdAt: gameRow.created_at,
      playerCount: players.length,
      initialScammerCount: settings?.initial_scammer_count ?? 3,
      securityManagerCount: settings?.security_manager_count ?? 3,
      startingBalance: settings?.starting_balance ?? DEFAULT_GAME_CONFIG.startingBalance,
      targets: settings?.target_configuration ?? {
        crew_member: 1600,
        scammer: 1800,
        security_manager: 1600,
      },
    },
    players,
  };
}

async function importSingleParticipant(
  gameId: string,
  startingBalance: number,
  crewTarget: number,
  entry: RosterEntryInput,
  usedAnonIds: Set<string>
): Promise<ImportResultItem> {
  const admin = createSupabaseAdminClient();
  const normalizedId = normalizeIdentifier(entry.participantIdentifier);

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, auth_user_id, anonymous_player_id, is_host, display_name")
    .eq("participant_identifier", normalizedId)
    .maybeSingle();

  let profileId: string;
  let anonymousPlayerId: string;
  let outcome: ImportResultItem["outcome"];
  let temporaryPasscode: string | null = null;
  let createdAuthUserId: string | null = null;

  if (existingProfile) {
    if (existingProfile.is_host) {
      return {
        participantIdentifier: normalizedId,
        displayName: entry.displayName,
        anonymousPlayerId: null,
        outcome: "skipped_error",
        temporaryPasscode: null,
        message: "Cannot enroll a Host account as a player.",
      };
    }

    const { data: existingEnrollment } = await admin
      .from("game_players")
      .select("id")
      .eq("game_id", gameId)
      .eq("profile_id", existingProfile.id)
      .maybeSingle();

    if (existingEnrollment) {
      return {
        participantIdentifier: normalizedId,
        displayName: existingProfile.display_name,
        anonymousPlayerId: existingProfile.anonymous_player_id,
        outcome: "already_enrolled",
        temporaryPasscode: null,
        message: "Already enrolled in this game.",
      };
    }

    profileId = existingProfile.id;
    anonymousPlayerId = existingProfile.anonymous_player_id;
    outcome = "enrolled_existing";
  } else {
    const passcode = entry.passcode ?? generateTemporaryPasscode(8);
    const syntheticEmail = buildParticipantAuthEmail(normalizedId);
    anonymousPlayerId = pickRandomAnonymousPlayerId(usedAnonIds);

    const { data: authCreated, error: authCreateError } = await admin.auth.admin.createUser({
      email: syntheticEmail,
      password: passcode,
      email_confirm: true,
      user_metadata: {
        participant_identifier: normalizedId,
      },
    });

    if (authCreateError || !authCreated.user) {
      return {
        participantIdentifier: normalizedId,
        displayName: entry.displayName,
        anonymousPlayerId: null,
        outcome: "skipped_error",
        temporaryPasscode: null,
        message: "Could not create Auth account (identifier may already exist in Auth).",
      };
    }

    createdAuthUserId = authCreated.user.id;

    const { data: newProfile, error: profileInsertError } = await admin
      .from("profiles")
      .insert({
        auth_user_id: createdAuthUserId,
        participant_identifier: normalizedId,
        display_name: entry.displayName,
        anonymous_player_id: anonymousPlayerId,
        is_host: false,
        account_status: "active",
      })
      .select("id")
      .single();

    if (profileInsertError || !newProfile) {
      await admin.auth.admin.deleteUser(createdAuthUserId);
      usedAnonIds.delete(anonymousPlayerId);
      return {
        participantIdentifier: normalizedId,
        displayName: entry.displayName,
        anonymousPlayerId: null,
        outcome: "skipped_error",
        temporaryPasscode: null,
        message: "Failed to create profile record; Auth account rolled back.",
      };
    }

    profileId = newProfile.id;
    temporaryPasscode = passcode;
    outcome = "created";
  }

  const { data: gamePlayer, error: gpInsertError } = await admin
    .from("game_players")
    .insert({
      game_id: gameId,
      profile_id: profileId,
      initial_role: "crew_member",
      player_role: "crew_member",
      status: "active",
      target_balance: crewTarget,
      report_used: false,
    })
    .select("id")
    .single();

  if (gpInsertError || !gamePlayer) {
    if (createdAuthUserId) {
      await admin.from("profiles").delete().eq("id", profileId);
      await admin.auth.admin.deleteUser(createdAuthUserId);
      usedAnonIds.delete(anonymousPlayerId);
    }
    return {
      participantIdentifier: normalizedId,
      displayName: entry.displayName,
      anonymousPlayerId: null,
      outcome: "skipped_error",
      temporaryPasscode: null,
      message: "Failed to enroll participant in game.",
    };
  }

  if (startingBalance > 0) {
    const { error: txError } = await admin.from("balance_transactions").insert({
      game_id: gameId,
      player_id: gamePlayer.id,
      amount: startingBalance,
      transaction_type: "starting_balance",
      reason: "Initial starting balance",
      idempotency_key: `start:${gameId}:${gamePlayer.id}`,
    });

    if (txError) {
      console.error("[Starting Balance TX Error]", txError);
      return {
        participantIdentifier: normalizedId,
        displayName: entry.displayName,
        anonymousPlayerId,
        outcome,
        temporaryPasscode,
        message: "Enrolled, but starting balance transaction failed — review ledger.",
      };
    }
  } else {
    await admin.from("public_player_balances").upsert(
      {
        game_id: gameId,
        anonymous_player_id: anonymousPlayerId,
        current_balance: 0,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "game_id,anonymous_player_id" }
    );
  }

  return {
    participantIdentifier: normalizedId,
    displayName: entry.displayName,
    anonymousPlayerId,
    outcome,
    temporaryPasscode,
    message:
      outcome === "created"
        ? "Created account and enrolled in lobby."
        : "Existing participant enrolled in lobby (previous passcode unchanged).",
  };
}

export async function importParticipantsToGame(
  hostProfileId: string,
  gameId: string,
  entries: RosterEntryInput[]
): Promise<{ results: ImportResultItem[]; detail: HostGameDetail }> {
  const admin = createSupabaseAdminClient();

  const { data: game } = await admin
    .from("game_sessions")
    .select("id, status")
    .eq("id", gameId)
    .maybeSingle();

  if (!game) {
    throw new AppError("Game not found.", 404);
  }

  if (game.status !== "lobby") {
    throw new AppError("Participants can only be imported while the game is in Lobby.", 409);
  }

  const [{ data: settingsData }, { data: existingProfiles }] = await Promise.all([
    admin
      .from("game_settings")
      .select("starting_balance, target_configuration")
      .eq("game_id", gameId)
      .single(),
    admin.from("profiles").select("anonymous_player_id"),
  ]);

  const startingBalance = settingsData?.starting_balance ?? DEFAULT_GAME_CONFIG.startingBalance;
  const targets = (settingsData?.target_configuration as TargetConfiguration | null) ?? {
    crew_member: 1600,
    scammer: 1800,
    security_manager: 1600,
  };

  const usedAnonIds = new Set<string>(
    (existingProfiles ?? []).map((p) => p.anonymous_player_id)
  );

  // Deduplicate identifiers within the submitted batch (case-insensitive)
  const seenInBatch = new Set<string>();
  const uniqueEntries: RosterEntryInput[] = [];
  const results: ImportResultItem[] = [];

  for (const entry of entries) {
    const normalized = normalizeIdentifier(entry.participantIdentifier);
    if (seenInBatch.has(normalized)) {
      results.push({
        participantIdentifier: normalized,
        displayName: entry.displayName,
        anonymousPlayerId: null,
        outcome: "skipped_error",
        temporaryPasscode: null,
        message: "Duplicate identifier in submitted batch.",
      });
      continue;
    }
    seenInBatch.add(normalized);
    uniqueEntries.push({ ...entry, participantIdentifier: normalized });
  }

  // Reserve anonymous IDs upfront before concurrent Auth calls to prevent race collisions
  for (let i = 0; i < uniqueEntries.length; i += 5) {
    const chunk = uniqueEntries.slice(i, i + 5);
    const chunkResults = await Promise.all(
      chunk.map((entry) =>
        importSingleParticipant(gameId, startingBalance, targets.crew_member, entry, usedAnonIds)
      )
    );
    results.push(...chunkResults);
  }

  await syncPublicBoardCounters(gameId);

  const createdCount = results.filter((r) => r.outcome === "created").length;
  const enrolledCount = results.filter((r) => r.outcome === "enrolled_existing").length;

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "roster_imported",
    event_data: {
      submitted: entries.length,
      created: createdCount,
      enrolled_existing: enrolledCount,
      skipped: results.filter((r) => r.outcome === "skipped_error" || r.outcome === "already_enrolled").length,
    },
  });

  const detail = await getHostGameDetail(gameId);
  return { results, detail };
}

export async function assignGameRoles(
  hostProfileId: string,
  gameId: string,
  input: RoleAssignmentInput
): Promise<HostGameDetail> {
  const admin = createSupabaseAdminClient();

  const { data: game } = await admin
    .from("game_sessions")
    .select("id, status")
    .eq("id", gameId)
    .maybeSingle();

  if (!game) {
    throw new AppError("Game not found.", 404);
  }

  if (game.status !== "lobby") {
    throw new AppError(
      "Direct role edits are locked once a game starts. Use secret conversion in Phase 7.",
      409
    );
  }

  const { data: settingsData } = await admin
    .from("game_settings")
    .select("target_configuration")
    .eq("game_id", gameId)
    .single();

  const targets = (settingsData?.target_configuration as TargetConfiguration | null) ?? {
    crew_member: 1600,
    scammer: 1800,
    security_manager: 1600,
  };

  if (input.mode === "manual") {
    const { data: targetPlayer } = await admin
      .from("game_players")
      .select("id, initial_role, player_role")
      .eq("id", input.playerId)
      .eq("game_id", gameId)
      .maybeSingle();

    if (!targetPlayer) {
      throw new AppError("Player not found in this game.", 404);
    }

    const { error: updateError } = await admin
      .from("game_players")
      .update({
        initial_role: input.role,
        player_role: input.role,
        target_balance: targets[input.role],
      })
      .eq("id", input.playerId)
      .eq("game_id", gameId);

    if (updateError) {
      throw new AppError("Failed to update player role.", 500);
    }

    await admin.from("game_audit_logs").insert({
      game_id: gameId,
      actor_profile_id: hostProfileId,
      event_type: "role_assigned_manual",
      event_data: {
        player_id: input.playerId,
        previous_role: targetPlayer.player_role,
        new_role: input.role,
      },
    });
  } else {
    const { data: playersData } = await admin
      .from("game_players")
      .select("id")
      .eq("game_id", gameId)
      .eq("status", "active");

    const activeIds = (playersData ?? []).map((p) => p.id);
    const totalSpecial = input.scammerCount + input.securityManagerCount;

    if (activeIds.length < 3) {
      throw new AppError("Need at least 3 enrolled players before randomizing roles.", 400);
    }

    if (totalSpecial >= activeIds.length) {
      throw new AppError(
        `Impostors (${input.scammerCount}) + Security Officers (${input.securityManagerCount}) must be fewer than total players (${activeIds.length}) so at least 1 Crew Member remains.`,
        400
      );
    }

    const shuffled = shuffleInPlace([...activeIds]);
    const scammerIds = shuffled.slice(0, input.scammerCount);
    const managerIds = shuffled.slice(input.scammerCount, totalSpecial);
    const crewIds = shuffled.slice(totalSpecial);

    const updates: PromiseLike<unknown>[] = [];

    if (scammerIds.length > 0) {
      updates.push(
        admin
          .from("game_players")
          .update({
            initial_role: "scammer",
            player_role: "scammer",
            target_balance: targets.scammer,
          })
          .eq("game_id", gameId)
          .in("id", scammerIds)
      );
    }

    if (managerIds.length > 0) {
      updates.push(
        admin
          .from("game_players")
          .update({
            initial_role: "security_manager",
            player_role: "security_manager",
            target_balance: targets.security_manager,
          })
          .eq("game_id", gameId)
          .in("id", managerIds)
      );
    }

    if (crewIds.length > 0) {
      updates.push(
        admin
          .from("game_players")
          .update({
            initial_role: "crew_member",
            player_role: "crew_member",
            target_balance: targets.crew_member,
          })
          .eq("game_id", gameId)
          .in("id", crewIds)
      );
    }

    await Promise.all(updates);

    await admin
      .from("game_settings")
      .update({
        initial_scammer_count: input.scammerCount,
        security_manager_count: input.securityManagerCount,
        updated_at: new Date().toISOString(),
      })
      .eq("game_id", gameId);

    await admin.from("game_audit_logs").insert({
      game_id: gameId,
      actor_profile_id: hostProfileId,
      event_type: "roles_randomized",
      event_data: {
        total_players: activeIds.length,
        scammer_count: input.scammerCount,
        security_manager_count: input.securityManagerCount,
        crew_count: crewIds.length,
      },
    });
  }

  await syncPublicBoardCounters(gameId);
  return getHostGameDetail(gameId);
}