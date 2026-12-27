import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import type { AuthContext } from "@/lib/auth/session";
import type { PlayerRole } from "@/types/game";

export interface ParticipantTransactionItem {
  id: string;
  amount: number;
  transactionType: string;
  reason: string;
  createdAt: string;
}

export interface ParticipantNotificationItem {
  id: string;
  notificationType: string;
  title: string;
  message: string;
  createdAt: string;
}

export interface ParticipantDashboardExtras {
  role: PlayerRole;
  roleLabel: string;
  roleBriefing: string;
  transactions: ParticipantTransactionItem[];
  notifications: ParticipantNotificationItem[];
}

const ROLE_META: Record<PlayerRole, { label: string; briefing: string }> = {
  crew_member: {
    label: "Crew Member",
    briefing:
      "Verify claims against official records before acting, protect your credits, reach your personal target, and save your single report token for credible threats.",
  },
  scammer: {
    label: "Impostor",
    briefing:
      "Blend in with the Crew, reach your higher personal credit target, and avoid getting reported. Identities of any other operatives stay hidden from this terminal.",
  },
  security_manager: {
    label: "Security Officer",
    briefing:
      "Handle your own missions carefully to reach your personal target, and use the Security Console to review incoming reports fairly against logged evidence.",
  },
};

export async function getParticipantDashboardExtras(
  ctx: AuthContext
): Promise<ParticipantDashboardExtras> {
  const player = ctx.activePlayer;
  if (!player) {
    throw new AppError("No active game enrollment found.", 403);
  }

  const admin = createSupabaseAdminClient();

  const [
    { data: playerRow, error: playerError },
    { data: txRows, error: txError },
    { data: notifRows, error: notifError },
  ] = await Promise.all([
    admin
      .from("game_players")
      .select("player_role")
      .eq("id", player.playerId)
      .eq("game_id", player.gameId)
      .maybeSingle(),
    admin
      .from("balance_transactions")
      .select("id, amount, transaction_type, reason, created_at")
      .eq("game_id", player.gameId)
      .eq("player_id", player.playerId)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("notifications")
      .select("id, notification_type, title, message, created_at")
      .eq("game_id", player.gameId)
      .eq("recipient_id", player.playerId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (playerError || !playerRow) {
    throw new AppError("Unable to load participant enrollment.", 404);
  }
  if (txError) {
    throw new AppError("Unable to load credit ledger.", 500);
  }
  if (notifError) {
    throw new AppError("Unable to load notifications.", 500);
  }

  const role = playerRow.player_role as PlayerRole;
  const meta = ROLE_META[role] ?? ROLE_META.crew_member;

  return {
    role,
    roleLabel: meta.label,
    roleBriefing: meta.briefing,
    transactions: (txRows ?? []).map((tx) => ({
      id: tx.id,
      amount: tx.amount,
      transactionType: tx.transaction_type,
      reason: tx.reason,
      createdAt: tx.created_at,
    })),
    notifications: (notifRows ?? []).map((n) => ({
      id: n.id,
      notificationType: n.notification_type,
      title: n.title,
      message: n.message,
      createdAt: n.created_at,
    })),
  };
}