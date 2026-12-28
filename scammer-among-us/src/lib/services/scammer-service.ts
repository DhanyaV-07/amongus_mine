import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import { DEFAULT_BRIBE_TIERS, DEFAULT_SCORING } from "@/constants/game-defaults";
import type { AuthContext } from "@/lib/auth/session";
import type {
  BribeStatus,
  BribeTier,
  BribeTierConfiguration,
  GameStatus,
  MissionStatus,
  PlayerStatus,
  ScoringConfiguration,
} from "@/types/game";

export interface ScammerMissionItem {
  id: string;
  roundNumber: number;
  missionType: "private_objective" | "trust_building" | "influence" | "round_mission";
  title: string;
  description: string;
  objective: string;
  reward: number;
  status: MissionStatus;
  completedAt: string | null;
}

export interface BribeRecipientItem {
  playerId: string;
  anonymousPlayerId: string;
  status: PlayerStatus;
}

export interface BribeOfferItem {
  id: string;
  scammerAnonymousId: string;
  managerAnonymousId: string;
  relatedInvestigationId: string | null;
  tier: BribeTier;
  amount: number;
  status: BribeStatus;
  expiresAt: string | null;
  offeredAt: string;
  respondedAt: string | null;
}

export interface ScammerOpsPayload {
  gameStatus: GameStatus;
  currentRound: number;
  playerStatus: PlayerStatus;
  currentBalance: number;
  allowBribeDebt: boolean;
  bribeTiers: BribeTierConfiguration;
  maxMissionCreditsPerRound: number;
  earnedMissionCreditsThisRound: number;
  missions: ScammerMissionItem[];
  officers: BribeRecipientItem[];
  sentBribes: BribeOfferItem[];
}

export interface SecurityBribesPayload {
  gameStatus: GameStatus;
  officerStatus: PlayerStatus;
  currentBalance: number;
  integrityMultiplier: number;
  offers: BribeOfferItem[];
}

type IdToAnonMap = Map<string, string>;

async function loadAnonIdsByPlayer(playerIds: string[]): Promise<IdToAnonMap> {
  const uniqueIds = Array.from(new Set(playerIds.filter(Boolean)));
  const map: IdToAnonMap = new Map();
  if (uniqueIds.length === 0) return map;

  const admin = createSupabaseAdminClient();
  const { data: players } = await admin
    .from("game_players")
    .select("id, profile_id")
    .in("id", uniqueIds);

  const profileIds = Array.from(new Set((players ?? []).map((p) => p.profile_id)));
  if (profileIds.length === 0) return map;

  const { data: profiles } = await admin
    .from("profiles")
    .select("id, anonymous_player_id")
    .in("id", profileIds);

  const profileMap: IdToAnonMap = new Map();
  (profiles ?? []).forEach((p) => profileMap.set(p.id, p.anonymous_player_id));
  (players ?? []).forEach((p) => {
    map.set(p.id, profileMap.get(p.profile_id) ?? "UNKNOWN");
  });
  return map;
}

async function assertActiveScammer(ctx: AuthContext): Promise<{
  playerId: string;
  gameId: string;
  status: PlayerStatus;
}> {
  const player = ctx.activePlayer;
  if (!player) {
    throw new AppError("No active game enrollment found.", 403);
  }
  const admin = createSupabaseAdminClient();
  const { data: row, error } = await admin
    .from("game_players")
    .select("id, game_id, player_role, status")
    .eq("id", player.playerId)
    .eq("game_id", player.gameId)
    .maybeSingle();

  if (error || !row) {
    throw new AppError("Player enrollment not found.", 404);
  }
  if (row.player_role !== "scammer") {
    throw new AppError("Covert operations are restricted to Impostors.", 403);
  }
  return {
    playerId: row.id,
    gameId: row.game_id,
    status: row.status as PlayerStatus,
  };
}

export async function ensureStarterMissionsForRound(
  gameId: string,
  playerId: string,
  roundNumber: number,
  scoring: ScoringConfiguration
): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { count } = await admin
    .from("scammer_missions")
    .select("id", { count: "exact", head: true })
    .eq("game_id", gameId)
    .eq("player_id", playerId)
    .eq("round_number", roundNumber);

  if ((count ?? 0) > 0) return;

  await admin.from("scammer_missions").insert([
    {
      game_id: gameId,
      player_id: playerId,
      round_number: roundNumber,
      mission_type: "trust_building",
      title: `Round ${roundNumber}: Build Crew Trust`,
      description: "Complete at least one genuine mission cleanly to maintain a credible profile.",
      objective: "Submit a verified decision without triggering suspicion.",
      reward: Math.max(0, scoring.scammer_trust_task),
      status: "assigned",
    },
    {
      game_id: gameId,
      player_id: playerId,
      round_number: roundNumber,
      mission_type: "round_mission",
      title: `Round ${roundNumber}: Covert Operation`,
      description: "Advance your personal credit target while avoiding Security scrutiny.",
      objective: "Confirm once your round cover action is complete.",
      reward: Math.max(0, scoring.scammer_round_mission),
      status: "assigned",
    },
  ]);
}

export async function expireOverdueBribes(gameId: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  await admin
    .from("bribe_offers")
    .update({ status: "expired", responded_at: nowIso })
    .eq("game_id", gameId)
    .eq("status", "pending")
    .lt("expires_at", nowIso);
}

export async function getScammerOpsPayload(ctx: AuthContext): Promise<ScammerOpsPayload> {
  const scammer = await assertActiveScammer(ctx);
  await expireOverdueBribes(scammer.gameId);

  const admin = createSupabaseAdminClient();
  const [{ data: gameRow }, { data: settingsRow }, { data: balanceRow }] = await Promise.all([
    admin.from("game_sessions").select("status, current_round").eq("id", scammer.gameId).maybeSingle(),
    admin
      .from("game_settings")
      .select("scoring_configuration, bribe_tiers, allow_bribe_debt, max_mission_credits_per_round")
      .eq("game_id", scammer.gameId)
      .maybeSingle(),
    admin
      .from("player_balances")
      .select("current_balance")
      .eq("game_id", scammer.gameId)
      .eq("player_id", scammer.playerId)
      .maybeSingle(),
  ]);

  if (!gameRow) throw new AppError("Game session not found.", 404);

  const currentRound = gameRow.current_round > 0 ? gameRow.current_round : 1;
  const scoring: ScoringConfiguration = {
    ...DEFAULT_SCORING,
    ...((settingsRow?.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
  };

  if (gameRow.status === "active" || gameRow.status === "final_round") {
    await ensureStarterMissionsForRound(scammer.gameId, scammer.playerId, currentRound, scoring);
  }

  const [{ data: missionRows }, { data: officerRows }, { data: bribeRows }] = await Promise.all([
    admin
      .from("scammer_missions")
      .select("id, round_number, mission_type, title, description, objective, reward, status, completed_at")
      .eq("game_id", scammer.gameId)
      .eq("player_id", scammer.playerId)
      .order("round_number", { ascending: false }),
    admin
      .from("game_players")
      .select("id, status")
      .eq("game_id", scammer.gameId)
      .eq("player_role", "security_manager")
      .eq("status", "active"),
    admin
      .from("bribe_offers")
      .select("id, scammer_id, manager_id, related_investigation_id, tier, amount, status, expires_at, offered_at, responded_at")
      .eq("game_id", scammer.gameId)
      .eq("scammer_id", scammer.playerId)
      .order("offered_at", { ascending: false }),
  ]);

  const allPlayerIds = [
    scammer.playerId,
    ...(officerRows ?? []).map((o) => o.id),
    ...(bribeRows ?? []).map((b) => b.manager_id),
  ];
  const anonMap = await loadAnonIdsByPlayer(allPlayerIds);

  const missions: ScammerMissionItem[] = (missionRows ?? []).map((m) => ({
    id: m.id,
    roundNumber: m.round_number,
    missionType: m.mission_type as ScammerMissionItem["missionType"],
    title: m.title,
    description: m.description,
    objective: m.objective,
    reward: m.reward,
    status: m.status as MissionStatus,
    completedAt: m.completed_at,
  }));

  const earnedMissionCreditsThisRound = missions
    .filter((m) => m.roundNumber === currentRound && m.status === "completed")
    .reduce((sum, m) => sum + m.reward, 0);

  return {
    gameStatus: gameRow.status as GameStatus,
    currentRound,
    playerStatus: scammer.status,
    currentBalance: balanceRow?.current_balance ?? 0,
    allowBribeDebt: Boolean(settingsRow?.allow_bribe_debt),
    bribeTiers: (settingsRow?.bribe_tiers ?? DEFAULT_BRIBE_TIERS) as BribeTierConfiguration,
    maxMissionCreditsPerRound: settingsRow?.max_mission_credits_per_round ?? 250,
    earnedMissionCreditsThisRound,
    missions,
    officers: (officerRows ?? []).map((o) => ({
      playerId: o.id,
      anonymousPlayerId: anonMap.get(o.id) ?? "UNKNOWN",
      status: o.status as PlayerStatus,
    })),
    sentBribes: (bribeRows ?? []).map((b) => ({
      id: b.id,
      scammerAnonymousId: anonMap.get(b.scammer_id) ?? "YOU",
      managerAnonymousId: anonMap.get(b.manager_id) ?? "OFFICER",
      relatedInvestigationId: b.related_investigation_id,
      tier: b.tier as BribeTier,
      amount: b.amount,
      status: b.status as BribeStatus,
      expiresAt: b.expires_at,
      offeredAt: b.offered_at,
      respondedAt: b.responded_at,
    })),
  };
}

export async function completeScammerMission(
  ctx: AuthContext,
  missionId: string
): Promise<{ missionId: string; rewardAwarded: number; newBalance: number }> {
  const scammer = await assertActiveScammer(ctx);
  if (scammer.status !== "active") {
    throw new AppError("Only active Impostors can complete covert missions.", 403);
  }

  const admin = createSupabaseAdminClient();
  const [{ data: gameRow }, { data: settingsRow }, { data: missionRow }] = await Promise.all([
    admin.from("game_sessions").select("status").eq("id", scammer.gameId).maybeSingle(),
    admin.from("game_settings").select("max_mission_credits_per_round").eq("game_id", scammer.gameId).maybeSingle(),
    admin
      .from("scammer_missions")
      .select("id, round_number, title, reward, status")
      .eq("id", missionId)
      .eq("game_id", scammer.gameId)
      .eq("player_id", scammer.playerId)
      .maybeSingle(),
  ]);

  if (!gameRow || (gameRow.status !== "active" && gameRow.status !== "final_round")) {
    throw new AppError("Missions can only be completed while the game is active.", 409);
  }
  if (!missionRow) {
    throw new AppError("Covert mission not found.", 404);
  }
  if (missionRow.status === "completed") {
    throw new AppError("This mission is already completed.", 409);
  }
  if (missionRow.status === "expired") {
    throw new AppError("This mission has expired.", 409);
  }

  const cap = settingsRow?.max_mission_credits_per_round ?? 250;
  const { data: doneSameRound } = await admin
    .from("scammer_missions")
    .select("reward")
    .eq("game_id", scammer.gameId)
    .eq("player_id", scammer.playerId)
    .eq("round_number", missionRow.round_number)
    .eq("status", "completed");

  const alreadyEarned = (doneSameRound ?? []).reduce((sum, r) => sum + (r.reward ?? 0), 0);
  const remainingCap = Math.max(0, cap - alreadyEarned);
  const rewardAwarded = Math.min(missionRow.reward, remainingCap);

  const nowIso = new Date().toISOString();
  const { data: claimed } = await admin
    .from("scammer_missions")
    .update({ status: "completed", completed_at: nowIso })
    .eq("id", missionId)
    .eq("player_id", scammer.playerId)
    .in("status", ["assigned", "in_progress"])
    .select("id")
    .maybeSingle();

  if (!claimed) {
    throw new AppError("Mission was already completed or closed.", 409);
  }

  if (rewardAwarded > 0) {
    const { error: txErr } = await admin.from("balance_transactions").insert({
      game_id: scammer.gameId,
      player_id: scammer.playerId,
      amount: rewardAwarded,
      transaction_type: "mission_reward",
      reason: `Covert mission completed: ${missionRow.title}`,
      idempotency_key: `scammer_mission:${scammer.gameId}:${missionId}`,
    });
    if (txErr && txErr.code !== "23505") {
      console.error("[Mission Reward Ledger Error]", txErr);
    }
  }

  await Promise.all([
    syncPublicBoardCounters(scammer.gameId),
    admin.from("game_audit_logs").insert({
      game_id: scammer.gameId,
      actor_profile_id: ctx.profile.id,
      actor_player_id: scammer.playerId,
      event_type: "scammer_mission_completed",
      event_data: {
        mission_id: missionId,
        round_number: missionRow.round_number,
        reward_awarded: rewardAwarded,
      },
    }),
  ]);

  const { data: balanceRow } = await admin
    .from("player_balances")
    .select("current_balance")
    .eq("game_id", scammer.gameId)
    .eq("player_id", scammer.playerId)
    .maybeSingle();

  return {
    missionId,
    rewardAwarded,
    newBalance: balanceRow?.current_balance ?? 0,
  };
}

export async function createBribeOffer(
  ctx: AuthContext,
  input: { managerId: string; tier: BribeTier; relatedInvestigationId?: string | null }
): Promise<BribeOfferItem> {
  const scammer = await assertActiveScammer(ctx);
  if (scammer.status !== "active") {
    throw new AppError("Only active Impostors can send bribe offers.", 403);
  }
  if (input.managerId === scammer.playerId) {
    throw new AppError("You cannot bribe yourself.", 400);
  }

  const admin = createSupabaseAdminClient();
  const [{ data: gameRow }, { data: settingsRow }, { data: officerRow }, { data: balanceRow }] =
    await Promise.all([
      admin.from("game_sessions").select("status").eq("id", scammer.gameId).maybeSingle(),
      admin
        .from("game_settings")
        .select("bribe_tiers, allow_bribe_debt")
        .eq("game_id", scammer.gameId)
        .maybeSingle(),
      admin
        .from("game_players")
        .select("id, player_role, status")
        .eq("id", input.managerId)
        .eq("game_id", scammer.gameId)
        .maybeSingle(),
      admin
        .from("player_balances")
        .select("current_balance")
        .eq("game_id", scammer.gameId)
        .eq("player_id", scammer.playerId)
        .maybeSingle(),
    ]);

  if (!gameRow || (gameRow.status !== "active" && gameRow.status !== "final_round")) {
    throw new AppError("Bribe offers can only be sent while the game is active.", 409);
  }
  if (!officerRow || officerRow.player_role !== "security_manager" || officerRow.status !== "active") {
    throw new AppError("Selected recipient is not an active Security Officer.", 400);
  }

  const tiers = (settingsRow?.bribe_tiers ?? DEFAULT_BRIBE_TIERS) as BribeTierConfiguration;
  const amount = Math.max(1, Math.trunc(tiers[input.tier] ?? DEFAULT_BRIBE_TIERS.low));
  const currentBalance = balanceRow?.current_balance ?? 0;

  if (!settingsRow?.allow_bribe_debt && currentBalance < amount) {
    throw new AppError(
      `Insufficient credits for a ${input.tier} offer (${amount} required, ${currentBalance} available).`,
      400
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 300 * 1000).toISOString();

  const { data: created, error } = await admin
    .from("bribe_offers")
    .insert({
      game_id: scammer.gameId,
      scammer_id: scammer.playerId,
      manager_id: input.managerId,
      related_investigation_id: input.relatedInvestigationId ?? null,
      tier: input.tier,
      amount,
      status: "pending",
      expires_at: expiresAt,
    })
    .select("id, scammer_id, manager_id, related_investigation_id, tier, amount, status, expires_at, offered_at, responded_at")
    .single();

  if (error || !created) {
    throw new AppError("Failed to send bribe offer.", 500);
  }

  const anonMap = await loadAnonIdsByPlayer([scammer.playerId, input.managerId]);

  await Promise.all([
    admin.from("notifications").insert({
      game_id: scammer.gameId,
      recipient_id: input.managerId,
      notification_type: "bribe_received",
      title: "Private Offer Received",
      message: `An anonymous operative sent a ${input.tier} tier credit offer (${amount} credits). Open Bribe Offers in the Security Console to respond.`,
      metadata: { bribe_id: created.id, amount, tier: input.tier },
    }),
    admin.from("game_audit_logs").insert({
      game_id: scammer.gameId,
      actor_profile_id: ctx.profile.id,
      actor_player_id: scammer.playerId,
      event_type: "bribe_offered",
      event_data: {
        bribe_id: created.id,
        manager_id: input.managerId,
        tier: input.tier,
        amount,
        expires_at: expiresAt,
      },
    }),
  ]);

  return {
    id: created.id,
    scammerAnonymousId: anonMap.get(created.scammer_id) ?? "YOU",
    managerAnonymousId: anonMap.get(created.manager_id) ?? "OFFICER",
    relatedInvestigationId: created.related_investigation_id,
    tier: created.tier as BribeTier,
    amount: created.amount,
    status: created.status as BribeStatus,
    expiresAt: created.expires_at,
    offeredAt: created.offered_at,
    respondedAt: created.responded_at,
  };
}

export async function getSecurityBribesPayload(
  ctx: AuthContext
): Promise<SecurityBribesPayload> {
  const officer = ctx.activePlayer!;
  await expireOverdueBribes(officer.gameId);

  const admin = createSupabaseAdminClient();
  const [{ data: gameRow }, { data: officerRow }, { data: balanceRow }, { data: settingsRow }, { data: offers }] =
    await Promise.all([
      admin.from("game_sessions").select("status").eq("id", officer.gameId).maybeSingle(),
      admin
        .from("game_players")
        .select("status")
        .eq("id", officer.playerId)
        .eq("game_id", officer.gameId)
        .maybeSingle(),
      admin
        .from("player_balances")
        .select("current_balance")
        .eq("game_id", officer.gameId)
        .eq("player_id", officer.playerId)
        .maybeSingle(),
      admin
        .from("game_settings")
        .select("scoring_configuration")
        .eq("game_id", officer.gameId)
        .maybeSingle(),
      admin
        .from("bribe_offers")
        .select("id, scammer_id, manager_id, related_investigation_id, tier, amount, status, expires_at, offered_at, responded_at")
        .eq("game_id", officer.gameId)
        .eq("manager_id", officer.playerId)
        .order("offered_at", { ascending: false }),
    ]);

  if (!gameRow || !officerRow) {
    throw new AppError("Security session not found.", 404);
  }

  const scoring: ScoringConfiguration = {
    ...DEFAULT_SCORING,
    ...((settingsRow?.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
  };
  const allIds = (offers ?? []).flatMap((o) => [o.scammer_id, o.manager_id]);
  const anonMap = await loadAnonIdsByPlayer(allIds);

  return {
    gameStatus: gameRow.status as GameStatus,
    officerStatus: officerRow.status as PlayerStatus,
    currentBalance: balanceRow?.current_balance ?? 0,
    integrityMultiplier: scoring.bribe_integrity_multiplier,
    offers: (offers ?? []).map((o) => ({
      id: o.id,
      scammerAnonymousId: anonMap.get(o.scammer_id) ?? "UNKNOWN",
      managerAnonymousId: anonMap.get(o.manager_id) ?? "YOU",
      relatedInvestigationId: o.related_investigation_id,
      tier: o.tier as BribeTier,
      amount: o.amount,
      status: o.status as BribeStatus,
      expiresAt: o.expires_at,
      offeredAt: o.offered_at,
      respondedAt: o.responded_at,
    })),
  };
}

export async function applyEndGameBribeIntegrityPenalties(
  gameId: string
): Promise<number> {
  const admin = createSupabaseAdminClient();
  const [{ data: settingsRow }, { data: acceptedBribes }] = await Promise.all([
    admin
      .from("game_settings")
      .select("scoring_configuration")
      .eq("game_id", gameId)
      .maybeSingle(),
    admin
      .from("bribe_offers")
      .select("id, manager_id, amount, tier")
      .eq("game_id", gameId)
      .eq("status", "accepted"),
  ]);

  const rows = acceptedBribes ?? [];
  if (rows.length === 0) return 0;

  const scoring: ScoringConfiguration = {
    ...DEFAULT_SCORING,
    ...((settingsRow?.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
  };
  const mult = Math.abs(scoring.bribe_integrity_multiplier ?? 2);
  if (mult <= 0) return 0;

  const penaltyTxs = rows.map((b) => ({
    game_id: gameId,
    player_id: b.manager_id,
    amount: -Math.round(b.amount * mult),
    transaction_type: "integrity_penalty" as const,
    reason: `End-game integrity penalty for accepted ${b.tier} bribe`,
    idempotency_key: `bribe_penalty:${gameId}:${b.id}`,
  }));

  const { data: inserted, error: txErr } = await admin
    .from("balance_transactions")
    .upsert(penaltyTxs, { onConflict: "idempotency_key", ignoreDuplicates: true })
    .select("id");

  if (txErr && txErr.code !== "23505") {
    console.error("[End-Game Bribe Penalty Error]", txErr);
    return 0;
  }
  return (inserted ?? []).length;
}

const ETHICAL_BRIBE_REJECT_BONUS = 50;

export async function respondToBribeOffer(
  ctx: AuthContext,
  bribeId: string,
  decision: "accepted" | "rejected"
): Promise<{
  bribeId: string;
  decision: "accepted" | "rejected";
  amount: number;
  integrityPenalty: number;
  newOfficerBalance: number;
}> {
  const officer = ctx.activePlayer!;
  await expireOverdueBribes(officer.gameId);

  const admin = createSupabaseAdminClient();
  const [{ data: gameRow }, { data: settingsRow }, { data: bribeRow }] = await Promise.all([
    admin.from("game_sessions").select("status").eq("id", officer.gameId).maybeSingle(),
    admin
      .from("game_settings")
      .select("scoring_configuration")
      .eq("game_id", officer.gameId)
      .maybeSingle(),
    admin
      .from("bribe_offers")
      .select("id, scammer_id, manager_id, tier, amount, status, expires_at")
      .eq("id", bribeId)
      .eq("game_id", officer.gameId)
      .eq("manager_id", officer.playerId)
      .maybeSingle(),
  ]);

  if (!gameRow || (gameRow.status !== "active" && gameRow.status !== "final_round")) {
    throw new AppError("Bribe responses are closed while the game is not active.", 409);
  }
  if (!bribeRow) {
    throw new AppError("Bribe offer not found.", 404);
  }
  if (bribeRow.status !== "pending") {
    throw new AppError(`This offer is already ${bribeRow.status}.`, 409);
  }

  const nowIso = new Date().toISOString();
  const { data: locked } = await admin
    .from("bribe_offers")
    .update({ status: decision, responded_at: nowIso })
    .eq("id", bribeId)
    .eq("manager_id", officer.playerId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (!locked) {
    throw new AppError("Offer was already answered or expired.", 409);
  }

  const scoring: ScoringConfiguration = {
    ...DEFAULT_SCORING,
    ...((settingsRow?.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
  };
  let integrityPenalty = 0;

  if (decision === "accepted") {
    const mult = Math.abs(scoring.bribe_integrity_multiplier ?? 0);
    // Recorded as pending end-game penalty (per rulebook 12.3): officer keeps live reward now,
    // and the 2x integrity penalty is applied automatically when the game finalizes.
    integrityPenalty = mult > 0 ? -Math.round(bribeRow.amount * mult) : 0;

    const txs = [
      {
        game_id: officer.gameId,
        player_id: bribeRow.scammer_id,
        amount: -bribeRow.amount,
        transaction_type: "bribe_transfer" as const,
        reason: `Private ${bribeRow.tier} offer accepted`,
        idempotency_key: `bribe_out:${officer.gameId}:${bribeId}`,
      },
      {
        game_id: officer.gameId,
        player_id: officer.playerId,
        amount: bribeRow.amount,
        transaction_type: "bribe_transfer" as const,
        reason: `Accepted private ${bribeRow.tier} offer (end-game integrity penalty pending)`,
        idempotency_key: `bribe_in:${officer.gameId}:${bribeId}`,
      },
    ];

    const { error: txErr } = await admin.from("balance_transactions").insert(txs);
    if (txErr && txErr.code !== "23505") {
      console.error("[Bribe Ledger Error]", txErr);
    }
  } else {
    // Ethical path: smaller righteous bonus for declining the bribe
    const { error: txErr } = await admin.from("balance_transactions").insert({
      game_id: officer.gameId,
      player_id: officer.playerId,
      amount: ETHICAL_BRIBE_REJECT_BONUS,
      transaction_type: "investigation_outcome",
      reason: `Ethical conduct bonus for rejecting a ${bribeRow.tier} bribe`,
      idempotency_key: `bribe_reject_bonus:${officer.gameId}:${bribeId}`,
    });
    if (txErr && txErr.code !== "23505") {
      console.error("[Ethical Bribe Bonus Error]", txErr);
    }
  }

  await Promise.all([
    admin.from("notifications").insert({
      game_id: officer.gameId,
      recipient_id: bribeRow.scammer_id,
      notification_type: "bribe_responded",
      title: `Offer ${decision === "accepted" ? "Accepted" : "Rejected"}`,
      message:
        decision === "accepted"
          ? `Your ${bribeRow.tier} offer (${bribeRow.amount} credits) was accepted.`
          : `Your ${bribeRow.tier} offer was declined.`,
      metadata: { bribe_id: bribeId, decision },
    }),
    admin.from("game_audit_logs").insert({
      game_id: officer.gameId,
      actor_profile_id: ctx.profile.id,
      actor_player_id: officer.playerId,
      event_type: "bribe_responded",
      event_data: {
        bribe_id: bribeId,
        scammer_id: bribeRow.scammer_id,
        decision,
        amount: bribeRow.amount,
        integrity_penalty: integrityPenalty,
      },
    }),
  ]);

  await syncPublicBoardCounters(officer.gameId);

  const { data: balanceRow } = await admin
    .from("player_balances")
    .select("current_balance")
    .eq("game_id", officer.gameId)
    .eq("player_id", officer.playerId)
    .maybeSingle();

  return {
    bribeId,
    decision,
    amount: bribeRow.amount,
    integrityPenalty,
    newOfficerBalance: balanceRow?.current_balance ?? 0,
  };
}