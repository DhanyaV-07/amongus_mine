import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import type { AccountStatus, AuthRole, GameStatus, PlayerRole, PlayerStatus } from "@/types/game";

export interface AuthenticatedProfile {
  id: string;
  authUserId: string;
  participantIdentifier: string;
  displayName: string;
  anonymousPlayerId: string;
  isHost: boolean;
  accountStatus: AccountStatus;
}

export interface ActivePlayerContext {
  playerId: string;
  gameId: string;
  gameName: string;
  gameStatus: GameStatus;
  currentRound: number;
  playerRole: PlayerRole;
  playerStatus: PlayerStatus;
  targetBalance: number;
  currentBalance: number;
  reportUsed: boolean;
}

export interface AuthContext {
  userId: string;
  profile: AuthenticatedProfile;
  role: AuthRole;
  activePlayer: ActivePlayerContext | null;
}

interface ProfileRow {
  id: string;
  auth_user_id: string | null;
  participant_identifier: string;
  display_name: string;
  anonymous_player_id: string;
  is_host: boolean;
  account_status: AccountStatus;
}

interface GamePlayerJoinRow {
  id: string;
  game_id: string;
  player_role: PlayerRole;
  status: PlayerStatus;
  target_balance: number;
  report_used: boolean;
  joined_at: string;
  game_sessions:
    | {
        id: string;
        game_name: string;
        status: GameStatus;
        current_round: number;
      }
    | {
        id: string;
        game_name: string;
        status: GameStatus;
        current_round: number;
      }[]
    | null;
}

function pickPrimaryGamePlayer(rows: GamePlayerJoinRow[]): {
  row: GamePlayerJoinRow;
  game: { id: string; game_name: string; status: GameStatus; current_round: number };
} | null {
  const priority: Record<GameStatus, number> = {
    active: 1,
    final_round: 2,
    paused: 3,
    lobby: 4,
    ended: 5,
    ended_early: 6,
  };

  const normalized = rows
    .map((row) => {
      const game = Array.isArray(row.game_sessions) ? row.game_sessions[0] : row.game_sessions;
      return game ? { row, game } : null;
    })
    .filter(
      (
        entry
      ): entry is {
        row: GamePlayerJoinRow;
        game: { id: string; game_name: string; status: GameStatus; current_round: number };
      } => entry !== null
    );

  if (normalized.length === 0) return null;

  normalized.sort((a, b) => {
    const rankDiff = priority[a.game.status] - priority[b.game.status];
    if (rankDiff !== 0) return rankDiff;
    return b.row.joined_at.localeCompare(a.row.joined_at);
  });

  return normalized[0];
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const admin = createSupabaseAdminClient();
  const { data: profileData, error: profileError } = await admin
    .from("profiles")
    .select("id, auth_user_id, participant_identifier, display_name, anonymous_player_id, is_host, account_status")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (profileError || !profileData) {
    return null;
  }

  const profileRow = profileData as ProfileRow;
  if (profileRow.account_status !== "active" || !profileRow.auth_user_id) {
    return null;
  }

  const profile: AuthenticatedProfile = {
    id: profileRow.id,
    authUserId: profileRow.auth_user_id,
    participantIdentifier: profileRow.participant_identifier,
    displayName: profileRow.display_name,
    anonymousPlayerId: profileRow.anonymous_player_id,
    isHost: profileRow.is_host,
    accountStatus: profileRow.account_status,
  };

  if (profile.isHost) {
    return {
      userId: user.id,
      profile,
      role: "host",
      activePlayer: null,
    };
  }

  const { data: gamePlayerRows, error: gpError } = await admin
    .from("game_players")
    .select(
      "id, game_id, player_role, status, target_balance, report_used, joined_at, game_sessions(id, game_name, status, current_round)"
    )
    .eq("profile_id", profile.id);

  if (gpError || !gamePlayerRows || gamePlayerRows.length === 0) {
    return null;
  }

  const primary = pickPrimaryGamePlayer(gamePlayerRows as unknown as GamePlayerJoinRow[]);
  if (!primary) {
    return null;
  }

  const { data: balanceRow } = await admin
    .from("player_balances")
    .select("current_balance")
    .eq("game_id", primary.game.id)
    .eq("player_id", primary.row.id)
    .maybeSingle();

  const activePlayer: ActivePlayerContext = {
    playerId: primary.row.id,
    gameId: primary.game.id,
    gameName: primary.game.game_name,
    gameStatus: primary.game.status,
    currentRound: primary.game.current_round,
    playerRole: primary.row.player_role,
    playerStatus: primary.row.status,
    targetBalance: primary.row.target_balance,
    currentBalance: balanceRow?.current_balance ?? 0,
    reportUsed: primary.row.report_used,
  };

  return {
    userId: user.id,
    profile,
    role: activePlayer.playerRole,
    activePlayer,
  };
}

export async function requireHostApi(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new AppError("Authentication required.", 401);
  }
  if (ctx.role !== "host" || !ctx.profile.isHost) {
    throw new AppError("Host authorization required.", 403);
  }
  return ctx;
}

export async function requireParticipantApi(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new AppError("Authentication required.", 401);
  }
  if (ctx.role === "host" || !ctx.activePlayer) {
    throw new AppError("Participant access required.", 403);
  }
  return ctx;
}

export async function requireSecurityManagerApi(): Promise<AuthContext> {
  const ctx = await requireParticipantApi();
  if (ctx.activePlayer?.playerRole !== "security_manager") {
    throw new AppError("Security Officer authorization required.", 403);
  }
  return ctx;
}

export async function requireHostPage(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login?reason=auth_required&next=/host/dashboard");
  }
  if (ctx.role !== "host" || !ctx.profile.isHost) {
    redirect("/unauthorized");
  }
  return ctx;
}

export async function requireParticipantPage(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login?reason=auth_required&next=/participant/dashboard");
  }
  if (ctx.role === "host") {
    redirect("/host/dashboard");
  }
  if (!ctx.activePlayer) {
    redirect("/unauthorized");
  }
  return ctx;
}

export async function requireSecurityManagerPage(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login?reason=auth_required&next=/security/dashboard");
  }
  if (ctx.role === "host") {
    redirect("/host/dashboard");
  }
  if (ctx.activePlayer?.playerRole !== "security_manager") {
    redirect("/unauthorized");
  }
  return ctx;
}