import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import type { AuthContext } from "@/lib/auth/session";
import type { GameStatus, PlayerRole, PlayerStatus } from "@/types/game";

export interface HostPlayerDebriefRow {
  playerId: string;
  anonymousPlayerId: string;
  displayName: string;
  participantIdentifier: string;
  role: PlayerRole;
  status: PlayerStatus;
  currentBalance: number;
  targetBalance: number;
  targetReached: boolean;
  submittedTasks: number;
  ignoredTasks: number;
  reportUsed: boolean;
}

export interface HostDebriefPayload {
  gameId: string;
  gameName: string;
  status: GameStatus;
  currentRound: number;
  totalPlayers: number;
  targetsReachedCount: number;
  neutralisedCount: number;
  totalReports: number;
  completedInvestigations: number;
  expiredInvestigations: number;
  acceptedBribesCount: number;
  standings: HostPlayerDebriefRow[];
}

export interface ParticipantDebriefPayload {
  gameName: string;
  status: GameStatus;
  currentRound: number;
  anonymousPlayerId: string;
  role: PlayerRole;
  statusLabel: PlayerStatus;
  currentBalance: number;
  targetBalance: number;
  targetReached: boolean;
  submittedTasks: number;
  ignoredTasks: number;
  reportUsed: boolean;
}

export async function getHostDebriefPayload(gameId: string): Promise<HostDebriefPayload> {
  const admin = createSupabaseAdminClient();

  const { data: game, error: gameErr } = await admin
    .from("game_sessions")
    .select("id, game_name, status, current_round")
    .eq("id", gameId)
    .maybeSingle();

  if (gameErr || !game) throw new AppError("Game not found.", 404);

  const [{ data: players }, { data: balances }, { data: reports }, { data: invs }, { data: bribes }] =
    await Promise.all([
      admin
        .from("game_players")
        .select("id, profile_id, player_role, status, target_balance, report_used")
        .eq("game_id", gameId),
      admin
        .from("player_balances")
        .select("player_id, current_balance")
        .eq("game_id", gameId),
      admin.from("reports").select("id").eq("game_id", gameId),
      admin.from("investigations").select("status").eq("game_id", gameId),
      admin.from("bribe_offers").select("status").eq("game_id", gameId),
    ]);

  const playerRows = players ?? [];
  const profileIds = Array.from(new Set(playerRows.map((p) => p.profile_id)));
  const playerIds = playerRows.map((p) => p.id);

  const profileMap = new Map<
    string,
    { anonymousPlayerId: string; displayName: string; participantIdentifier: string }
  >();
  if (profileIds.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, anonymous_player_id, display_name, participant_identifier")
      .in("id", profileIds);
    (profiles ?? []).forEach((pr) => {
      profileMap.set(pr.id, {
        anonymousPlayerId: pr.anonymous_player_id,
        displayName: pr.display_name,
        participantIdentifier: pr.participant_identifier,
      });
    });
  }

  const balanceByPlayer = new Map<string, number>();
  (balances ?? []).forEach((b) => balanceByPlayer.set(b.player_id, b.current_balance));

  const submittedByPlayer = new Map<string, number>();
  const ignoredByPlayer = new Map<string, number>();
  if (playerIds.length > 0) {
    const { data: assignments } = await admin
      .from("task_assignments")
      .select("recipient_id, status")
      .in("recipient_id", playerIds);

    (assignments ?? []).forEach((a) => {
      if (a.status === "submitted") {
        submittedByPlayer.set(a.recipient_id, (submittedByPlayer.get(a.recipient_id) ?? 0) + 1);
      } else if (a.status === "ignored") {
        ignoredByPlayer.set(a.recipient_id, (ignoredByPlayer.get(a.recipient_id) ?? 0) + 1);
      }
    });
  }

  const standings: HostPlayerDebriefRow[] = playerRows
    .map((p) => {
      const prof = profileMap.get(p.profile_id);
      const currentBalance = balanceByPlayer.get(p.id) ?? 0;
      return {
        playerId: p.id,
        anonymousPlayerId: prof?.anonymousPlayerId ?? "PLAYER",
        displayName: prof?.displayName ?? "Participant",
        participantIdentifier: prof?.participantIdentifier ?? "—",
        role: p.player_role as PlayerRole,
        status: p.status as PlayerStatus,
        currentBalance,
        targetBalance: p.target_balance,
        targetReached: currentBalance >= p.target_balance,
        submittedTasks: submittedByPlayer.get(p.id) ?? 0,
        ignoredTasks: ignoredByPlayer.get(p.id) ?? 0,
        reportUsed: Boolean(p.report_used),
      };
    })
    .sort((a, b) => b.currentBalance - a.currentBalance);

  const invRows = invs ?? [];
  const bribeRows = bribes ?? [];

  return {
    gameId: game.id,
    gameName: game.game_name,
    status: game.status as GameStatus,
    currentRound: game.current_round,
    totalPlayers: standings.length,
    targetsReachedCount: standings.filter((s) => s.targetReached).length,
    neutralisedCount: standings.filter((s) => s.status === "neutralised").length,
    totalReports: (reports ?? []).length,
    completedInvestigations: invRows.filter((i) => i.status === "completed").length,
    expiredInvestigations: invRows.filter((i) => i.status === "expired").length,
    acceptedBribesCount: bribeRows.filter((b) => b.status === "accepted").length,
    standings,
  };
}

export async function getParticipantDebriefPayload(
  ctx: AuthContext
): Promise<ParticipantDebriefPayload> {
  const player = ctx.activePlayer!;
  const admin = createSupabaseAdminClient();

  const [{ data: game }, { data: playerRow }, { data: balanceRow }, { data: assignments }] =
    await Promise.all([
      admin
        .from("game_sessions")
        .select("game_name, status, current_round")
        .eq("id", player.gameId)
        .maybeSingle(),
      admin
        .from("game_players")
        .select("player_role, status, target_balance, report_used")
        .eq("id", player.playerId)
        .eq("game_id", player.gameId)
        .maybeSingle(),
      admin
        .from("player_balances")
        .select("current_balance")
        .eq("game_id", player.gameId)
        .eq("player_id", player.playerId)
        .maybeSingle(),
      admin
        .from("task_assignments")
        .select("status")
        .eq("recipient_id", player.playerId),
    ]);

  if (!game || !playerRow) throw new AppError("Debrief not available.", 404);

  const currentBalance = balanceRow?.current_balance ?? 0;
  const targetBalance = playerRow.target_balance ?? 1600;
  const rows = assignments ?? [];

  return {
    gameName: game.game_name,
    status: game.status as GameStatus,
    currentRound: game.current_round,
    anonymousPlayerId: ctx.profile.anonymousPlayerId,
    role: playerRow.player_role as PlayerRole,
    statusLabel: playerRow.status as PlayerStatus,
    currentBalance,
    targetBalance,
    targetReached: currentBalance >= targetBalance,
    submittedTasks: rows.filter((a) => a.status === "submitted").length,
    ignoredTasks: rows.filter((a) => a.status === "ignored").length,
    reportUsed: Boolean(playerRow.report_used),
  };
}