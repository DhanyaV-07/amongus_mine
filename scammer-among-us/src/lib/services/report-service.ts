import "server-only";
import crypto from "crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import type { AuthContext } from "@/lib/auth/session";
import type { CreateReportInput } from "@/lib/validations/security-phase5";
import type { GameStatus, PlayerStatus, ReportStatus } from "@/types/game";

export interface ReportablePlayerItem {
  playerId: string;
  anonymousPlayerId: string;
  status: PlayerStatus;
}

export interface ReportableTaskItem {
  taskId: string;
  title: string;
  roundNumber: number;
}

export interface OwnReportSummary {
  id: string;
  caseCode: string;
  reportedAnonymousId: string;
  reasonCategory: string;
  reason: string;
  relatedTaskTitle: string | null;
  status: ReportStatus;
  submittedAt: string;
  outcomeSummary: string;
}

export interface ParticipantReportsPayload {
  gameStatus: GameStatus;
  playerStatus: PlayerStatus;
  reportUsed: boolean;
  canSubmitReport: boolean;
  targets: ReportablePlayerItem[];
  tasks: ReportableTaskItem[];
  ownReport: OwnReportSummary | null;
}

function formatOutcomeSummary(status: ReportStatus, decision: string | null): string {
  if (status === "open") return "Queued for Security review.";
  if (status === "claimed") return "Under active investigation by Security.";
  if (status === "expired") return "Closed — investigation timer expired before a verdict.";
  if (decision === "substantiated") return "Closed — report actioned by Security.";
  if (decision === "dismissed") return "Closed — case dismissed after review.";
  return "Closed after review.";
}

async function generateCaseCode(gameId: string, attempt: number): Promise<string> {
  const admin = createSupabaseAdminClient();
  const { count } = await admin
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("game_id", gameId);

  const nextNum = (count ?? 0) + 1 + attempt;
  if (attempt >= 3) {
    return `CASE-${String(nextNum).padStart(3, "0")}-${crypto.randomInt(10, 99)}`;
  }
  return `CASE-${String(nextNum).padStart(3, "0")}`;
}

export async function getParticipantReportsData(
  ctx: AuthContext
): Promise<ParticipantReportsPayload> {
  const player = ctx.activePlayer!;
  const admin = createSupabaseAdminClient();

  const [
    { data: gameRow, error: gameError },
    { data: selfRow, error: selfError },
    { data: rosterRows, error: rosterError },
    { data: assignmentsData },
    { data: ownReportRow },
  ] = await Promise.all([
    admin.from("game_sessions").select("status").eq("id", player.gameId).maybeSingle(),
    admin
      .from("game_players")
      .select("status, report_used")
      .eq("id", player.playerId)
      .eq("game_id", player.gameId)
      .maybeSingle(),
    admin
      .from("game_players")
      .select("id, profile_id, status")
      .eq("game_id", player.gameId)
      .neq("id", player.playerId)
      .neq("status", "neutralised"),
    admin
      .from("task_assignments")
      .select("task_id")
      .eq("recipient_id", player.playerId),
    admin
      .from("reports")
      .select(
        "id, case_code, reported_player_id, related_task_id, reason_category, reason, status, submitted_at"
      )
      .eq("game_id", player.gameId)
      .eq("reporter_id", player.playerId)
      .maybeSingle(),
  ]);

  if (gameError || !gameRow || selfError || !selfRow) {
    throw new AppError("Unable to load reporting state.", 404);
  }
  if (rosterError) {
    throw new AppError("Unable to load player directory.", 500);
  }

  const profileIds = Array.from(new Set((rosterRows ?? []).map((r) => r.profile_id)));
  const playerProfileMap = new Map<string, string>();
  if (ownReportRow) {
    const { data: targetPlayer } = await admin
      .from("game_players")
      .select("profile_id")
      .eq("id", ownReportRow.reported_player_id)
      .eq("game_id", player.gameId)
      .maybeSingle();
    if (targetPlayer && !profileIds.includes(targetPlayer.profile_id)) {
      profileIds.push(targetPlayer.profile_id);
    }
    if (targetPlayer) {
      playerProfileMap.set(ownReportRow.reported_player_id, targetPlayer.profile_id);
    }
  }

  const anonByProfileId = new Map<string, string>();
  if (profileIds.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, anonymous_player_id")
      .in("id", profileIds);
    (profiles ?? []).forEach((p) => anonByProfileId.set(p.id, p.anonymous_player_id));
  }

  const targets: ReportablePlayerItem[] = (rosterRows ?? [])
    .map((r) => ({
      playerId: r.id,
      anonymousPlayerId: anonByProfileId.get(r.profile_id) ?? "UNKNOWN",
      status: r.status as PlayerStatus,
    }))
    .sort((a, b) => a.anonymousPlayerId.localeCompare(b.anonymousPlayerId));

  const assignedTaskIds = Array.from(new Set((assignmentsData ?? []).map((a) => a.task_id)));
  if (ownReportRow?.related_task_id && !assignedTaskIds.includes(ownReportRow.related_task_id)) {
    assignedTaskIds.push(ownReportRow.related_task_id);
  }

  const taskById = new Map<string, ReportableTaskItem>();
  if (assignedTaskIds.length > 0) {
    const { data: taskRows } = await admin
      .from("tasks")
      .select("id, title, round_number")
      .eq("game_id", player.gameId)
      .in("id", assignedTaskIds)
      .order("round_number", { ascending: true });

    (taskRows ?? []).forEach((t) => {
      taskById.set(t.id, {
        taskId: t.id,
        title: t.title,
        roundNumber: t.round_number,
      });
    });
  }

  let ownReport: OwnReportSummary | null = null;
  if (ownReportRow) {
    const { data: invRow } = await admin
      .from("investigations")
      .select("decision")
      .eq("report_id", ownReportRow.id)
      .maybeSingle();

    const targetProfileId = playerProfileMap.get(ownReportRow.reported_player_id);
    const reportedAnon =
      (targetProfileId ? anonByProfileId.get(targetProfileId) : null) ?? "UNKNOWN";
    const status = ownReportRow.status as ReportStatus;

    ownReport = {
      id: ownReportRow.id,
      caseCode: ownReportRow.case_code,
      reportedAnonymousId: reportedAnon,
      reasonCategory: ownReportRow.reason_category,
      reason: ownReportRow.reason,
      relatedTaskTitle: ownReportRow.related_task_id
        ? (taskById.get(ownReportRow.related_task_id)?.title ?? null)
        : null,
      status,
      submittedAt: ownReportRow.submitted_at,
      outcomeSummary: formatOutcomeSummary(status, invRow?.decision ?? null),
    };
  }

  const gameStatus = gameRow.status as GameStatus;
  const playerStatus = selfRow.status as PlayerStatus;
  const reportUsed = Boolean(selfRow.report_used) || ownReport !== null;
  const canSubmitReport =
    !reportUsed &&
    playerStatus === "active" &&
    (gameStatus === "active" || gameStatus === "final_round");

  return {
    gameStatus,
    playerStatus,
    reportUsed,
    canSubmitReport,
    targets,
    tasks: Array.from(taskById.values()),
    ownReport,
  };
}

export async function submitParticipantReport(
  ctx: AuthContext,
  input: CreateReportInput
): Promise<OwnReportSummary> {
  const player = ctx.activePlayer!;
  const admin = createSupabaseAdminClient();

  if (input.reportedPlayerId === player.playerId) {
    throw new AppError("You cannot file a report against yourself.", 400);
  }

  const [{ data: gameRow }, { data: selfRow }, { data: targetRow }] = await Promise.all([
    admin.from("game_sessions").select("status").eq("id", player.gameId).maybeSingle(),
    admin
      .from("game_players")
      .select("id, status, report_used")
      .eq("id", player.playerId)
      .eq("game_id", player.gameId)
      .maybeSingle(),
    admin
      .from("game_players")
      .select("id, profile_id, status")
      .eq("id", input.reportedPlayerId)
      .eq("game_id", player.gameId)
      .maybeSingle(),
  ]);

  if (!gameRow || !selfRow) {
    throw new AppError("Game enrollment not found.", 404);
  }
  const gameStatus = gameRow.status as GameStatus;
  if (gameStatus === "paused") {
    throw new AppError("Reporting is paused while the game is paused.", 409);
  }
  if (gameStatus !== "active" && gameStatus !== "final_round") {
    throw new AppError("Reports can only be filed while the game is active.", 409);
  }
  if (selfRow.status === "neutralised") {
    throw new AppError("Neutralised players cannot file reports.", 403);
  }
  if (selfRow.status === "restricted") {
    throw new AppError("Restricted terminals cannot file reports pending review.", 403);
  }
  if (!targetRow) {
    throw new AppError("Reported player was not found in this game.", 404);
  }
  if (targetRow.status === "neutralised") {
    throw new AppError("That player has already been neutralised.", 409);
  }

  let relatedTaskTitle: string | null = null;
  if (input.relatedTaskId) {
    const { data: taskRow } = await admin
      .from("tasks")
      .select("id, title")
      .eq("id", input.relatedTaskId)
      .eq("game_id", player.gameId)
      .maybeSingle();

    if (!taskRow) {
      throw new AppError("Selected related mission does not belong to this game.", 400);
    }
    relatedTaskTitle = taskRow.title;
  }

  // Atomically claim the player's single report token
  const { data: tokenClaimed, error: tokenError } = await admin
    .from("game_players")
    .update({ report_used: true })
    .eq("id", player.playerId)
    .eq("game_id", player.gameId)
    .eq("report_used", false)
    .select("id")
    .maybeSingle();

  if (tokenError) {
    throw new AppError("Failed to reserve your report token.", 500);
  }
  if (!tokenClaimed) {
    throw new AppError("You have already used your single report token for this game.", 409);
  }

  let inserted: {
    id: string;
    case_code: string;
    reason_category: string;
    reason: string;
    status: ReportStatus;
    submitted_at: string;
  } | null = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const caseCode = await generateCaseCode(player.gameId, attempt);
    const { data, error } = await admin
      .from("reports")
      .insert({
        game_id: player.gameId,
        case_code: caseCode,
        reporter_id: player.playerId,
        reported_player_id: input.reportedPlayerId,
        related_task_id: input.relatedTaskId ?? null,
        reason_category: input.reasonCategory,
        reason: input.reason,
        status: "open",
      })
      .select("id, case_code, reason_category, reason, status, submitted_at")
      .single();

    if (!error && data) {
      inserted = data as {
        id: string;
        case_code: string;
        reason_category: string;
        reason: string;
        status: ReportStatus;
        submitted_at: string;
      };
      break;
    }

    if (error?.code === "23505") {
      if (error.message.includes("reporter_id")) {
        throw new AppError("You have already filed a report in this game.", 409);
      }
      continue;
    }

    // Roll back token on unexpected DB error
    await admin
      .from("game_players")
      .update({ report_used: false })
      .eq("id", player.playerId)
      .eq("game_id", player.gameId);
    throw new AppError("Failed to submit report.", 500);
  }

  if (!inserted) {
    await admin
      .from("game_players")
      .update({ report_used: false })
      .eq("id", player.playerId)
      .eq("game_id", player.gameId);
    throw new AppError("Could not allocate a unique case code. Please try again.", 500);
  }

  const [{ data: targetProfile }, { data: officers }] = await Promise.all([
    admin
      .from("profiles")
      .select("anonymous_player_id")
      .eq("id", targetRow.profile_id)
      .maybeSingle(),
    admin
      .from("game_players")
      .select("id")
      .eq("game_id", player.gameId)
      .eq("player_role", "security_manager")
      .eq("status", "active"),
  ]);

  const reportedAnon = targetProfile?.anonymous_player_id ?? "UNKNOWN";
  const eligibleOfficers = (officers ?? []).filter(
    (o) => o.id !== player.playerId && o.id !== input.reportedPlayerId
  );

  await Promise.all([
    eligibleOfficers.length > 0
      ? admin.from("notifications").insert(
          eligibleOfficers.map((o) => ({
            game_id: player.gameId,
            recipient_id: o.id,
            notification_type: "report_filed",
            title: `New Case Filed: ${inserted!.case_code}`,
            message: `Suspect ${reportedAnon} was reported under "${input.reasonCategory.replaceAll("_", " ")}". Claim it from the Security Console.`,
            metadata: { report_id: inserted!.id, case_code: inserted!.case_code },
          }))
        )
      : Promise.resolve(),
    admin.from("game_audit_logs").insert({
      game_id: player.gameId,
      actor_profile_id: ctx.profile.id,
      actor_player_id: player.playerId,
      event_type: "report_submitted",
      event_data: {
        report_id: inserted.id,
        case_code: inserted.case_code,
        reported_player_id: input.reportedPlayerId,
        reported_anonymous_id: reportedAnon,
        related_task_id: input.relatedTaskId ?? null,
        reason_category: input.reasonCategory,
      },
    }),
  ]);

  return {
    id: inserted.id,
    caseCode: inserted.case_code,
    reportedAnonymousId: reportedAnon,
    reasonCategory: inserted.reason_category,
    reason: inserted.reason,
    relatedTaskTitle,
    status: inserted.status,
    submittedAt: inserted.submitted_at,
    outcomeSummary: formatOutcomeSummary(inserted.status, null),
  };
}