import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import type { GameStatus, PublicBoardState, PublicPlayerBalance } from "@/types/game";

export interface BoardGameOption {
  gameId: string;
  gameName: string;
  status: GameStatus;
  currentRound: number;
}

export interface PublicBoardPayload {
  games: BoardGameOption[];
  board: PublicBoardState | null;
  leaderboard: PublicPlayerBalance[];
}

const STATUS_PRIORITY: Record<GameStatus, number> = {
  active: 0,
  final_round: 1,
  paused: 2,
  lobby: 3,
  ended: 4,
  ended_early: 5,
};

export async function getPublicBoardPayload(requestedGameId?: string): Promise<PublicBoardPayload> {
  const admin = createSupabaseAdminClient();

  const { data: sessions } = await admin
    .from("game_sessions")
    .select("id, game_name, status, current_round, created_at")
    .order("created_at", { ascending: false })
    .limit(25);

  const sessionRows = sessions ?? [];
  if (sessionRows.length === 0) {
    return { games: [], board: null, leaderboard: [] };
  }

  const sortedSessions = [...sessionRows].sort((a, b) => {
    const pa = STATUS_PRIORITY[a.status as GameStatus] ?? 9;
    const pb = STATUS_PRIORITY[b.status as GameStatus] ?? 9;
    if (pa !== pb) return pa - pb;
    return String(b.created_at).localeCompare(String(a.created_at));
  });

  const games: BoardGameOption[] = sortedSessions.map((s) => ({
    gameId: s.id,
    gameName: s.game_name,
    status: s.status as GameStatus,
    currentRound: s.current_round,
  }));

  const selected =
    (requestedGameId ? sortedSessions.find((s) => s.id === requestedGameId) : null) ??
    sortedSessions[0];

  let [{ data: boardRow }, { data: players }] = await Promise.all([
    admin
      .from("public_board_state")
      .select(
        "game_id, game_name, status, current_round, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds, active_participant_count, active_scammer_count, neutralised_count, aggregate_credit_volume, updated_at"
      )
      .eq("game_id", selected.id)
      .maybeSingle(),
    admin
      .from("game_players")
      .select("id, profile_id")
      .eq("game_id", selected.id),
  ]);

  if (!boardRow) {
    await syncPublicBoardCounters(selected.id);
    const refetched = await admin
      .from("public_board_state")
      .select(
        "game_id, game_name, status, current_round, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds, active_participant_count, active_scammer_count, neutralised_count, aggregate_credit_volume, updated_at"
      )
      .eq("game_id", selected.id)
      .maybeSingle();
    boardRow = refetched.data;
  }

  const playerRows = players ?? [];
  const playerIds = playerRows.map((p) => p.id);
  const profileIds = Array.from(new Set(playerRows.map((p) => p.profile_id)));

  const anonByPlayerId = new Map<string, string>();
  if (profileIds.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, anonymous_player_id")
      .in("id", profileIds);
    const anonByProfile = new Map<string, string>();
    (profiles ?? []).forEach((pr) => anonByProfile.set(pr.id, pr.anonymous_player_id));
    playerRows.forEach((pl) => {
      anonByPlayerId.set(pl.id, anonByProfile.get(pl.profile_id) ?? "PLAYER");
    });
  }

  const balancesMap = new Map<string, number>();
  if (playerIds.length > 0) {
    const { data: balances } = await admin
      .from("player_balances")
      .select("player_id, current_balance")
      .eq("game_id", selected.id)
      .in("player_id", playerIds);
    (balances ?? []).forEach((b) => balancesMap.set(b.player_id, b.current_balance));
  }

  const updatedAt = boardRow?.updated_at ?? new Date().toISOString();
  const leaderboard: PublicPlayerBalance[] = playerIds
    .map((pid) => ({
      game_id: selected.id,
      anonymous_player_id: anonByPlayerId.get(pid) ?? "PLAYER",
      current_balance: balancesMap.get(pid) ?? 0,
      updated_at: updatedAt,
    }))
    .sort((a, b) => {
      if (b.current_balance !== a.current_balance) return b.current_balance - a.current_balance;
      return a.anonymous_player_id.localeCompare(b.anonymous_player_id);
    });

  const board: PublicBoardState = boardRow
    ? (boardRow as PublicBoardState)
    : {
        game_id: selected.id,
        game_name: selected.game_name,
        status: selected.status as GameStatus,
        current_round: selected.current_round,
        round_ends_at: null,
        final_round_ends_at: null,
        remaining_game_seconds: null,
        remaining_round_seconds: null,
        active_participant_count: playerIds.length,
        active_scammer_count: 0,
        neutralised_count: 0,
        aggregate_credit_volume: 0,
        updated_at: updatedAt,
      };

  return { games, board, leaderboard };
}