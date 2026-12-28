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
      "Open each Mission and click Verify before deciding — it does not give the answer, it shows records to check (and earns +25 bonus credits when correct). Watch for Forensic Sweep clues (CLUE-R1, CLUE-R2, CLUE-R3) inside Verify to track the Impostor's anonymous ID (PLY-XXX). Reach your target balance and save your 1 Report token for a concrete suspect.",
  },
  scammer: {
    label: "Impostor",
    briefing:
      "Blend in with the Crew, reach your higher credit target, and avoid getting reported. Open the Covert Ops & Bribes tab to claim private missions (capped per round) and send fixed-tier bribe offers (100 / 200 / 300 credits) to Security Officers. Watch out — Forensic Sweep clues may narrow down your public ID as rounds advance.",
  },
  security_manager: {
    label: "Security Officer",
    briefing:
      "Complete your own missions normally to reach your target, and open the Security Console to claim incoming player reports one at a time (2-minute timer). Always inspect case evidence and Forensic Sweep clues before issuing a verdict. Check the Bribe Offers tab for private offers — accepting gives credits now but triggers a 2× integrity penalty.",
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