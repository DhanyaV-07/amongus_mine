import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import { DEFAULT_SCORING } from "@/constants/game-defaults";
import type { AuthContext } from "@/lib/auth/session";
import type { DecideInvestigationInput } from "@/lib/validations/security-phase5";
import type {
  EvidenceType,
  GameStatus,
  InvestigationDecision,
  InvestigationStatus,
  PlayerStatus,
  ReportStatus,
  ScoringConfiguration,
} from "@/types/game";

export interface QueueReportItem {
  id: string;
  caseCode: string;
  reporterAnonymousId: string;
  reportedAnonymousId: string;
  relatedTaskId: string | null;
  relatedTaskTitle: string | null;
  reasonCategory: string;
  reason: string;
  status: ReportStatus;
  submittedAt: string;
  conflictOfInterest: boolean;
  claimedByMe: boolean;
  investigationId: string | null;
  investigationStatus: InvestigationStatus | null;
  investigationDecision: InvestigationDecision | null;
  deadlineAt: string | null;
  remainingSecondsAtPause: number | null;
}

export interface CaseEvidenceItem {
  id: string;
  refCode: string;
  evidenceType: EvidenceType;
  title: string;
  accessScope: "task_linked" | "investigation_only" | "game_wide";
  content: Record<string, unknown>;
}

export interface SuspectActivityItem {
  taskId: string;
  taskTitle: string;
  roundNumber: number;
  status: string;
  submittedAction: string | null;
  submittedAt: string | null;
  verifiedEvidenceCount: number;
}

export interface ActiveInvestigationDetail {
  investigationId: string;
  reportId: string;
  caseCode: string;
  status: InvestigationStatus;
  claimedAt: string;
  deadlineAt: string;
  remainingSecondsAtPause: number | null;
  decision: InvestigationDecision | null;
  decisionReason: string | null;
  evidenceRefs: string[];
  completedAt: string | null;
  report: {
    reporterAnonymousId: string;
    reportedAnonymousId: string;
    reportedStatus: PlayerStatus;
    reportedBalance: number;
    reasonCategory: string;
    reason: string;
    submittedAt: string;
    relatedTask: {
      id: string;
      title: string;
      description: string;
      senderDisplay: string;
      roundNumber: number;
    } | null;
  };
  suspectTelemetry: {
    totalAssigned: number;
    submittedCount: number;
    ignoredCount: number;
    evidenceViewedCount: number;
    recentTasks: SuspectActivityItem[];
  };
  evidence: CaseEvidenceItem[];
}

export interface SecurityConsolePayload {
  game: {
    id: string;
    name: string;
    status: GameStatus;
    currentRound: number;
    investigationDurationSeconds: number;
    masterEndsAt: string | null;
    roundEndsAt: string | null;
    finalRoundEndsAt: string | null;
    remainingGameSeconds: number | null;
    remainingRoundSeconds: number | null;
  };
  officer: {
    playerId: string;
    anonymousPlayerId: string;
    status: PlayerStatus;
    currentBalance: number;
  };
  activeInvestigation: ActiveInvestigationDetail | null;
  openQueue: QueueReportItem[];
  claimedQueue: QueueReportItem[];
  history: QueueReportItem[];
  expiredNowCount: number;
  pendingBribesCount: number;
}

export interface VerdictResult {
  investigationId: string;
  reportId: string;
  caseCode: string;
  decision: "substantiated" | "dismissed";
  outcomeLabel: string;
  officerScoreDelta: number;
  newOfficerBalance: number;
  completedAt: string;
}

async function loadScoringConfig(gameId: string): Promise<{
  scoring: ScoringConfiguration;
  investigationDurationSeconds: number;
}> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("game_settings")
    .select("scoring_configuration, investigation_duration_seconds")
    .eq("game_id", gameId)
    .maybeSingle();

  return {
    scoring: {
      ...DEFAULT_SCORING,
      ...((data?.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
    },
    investigationDurationSeconds: data?.investigation_duration_seconds ?? 120,
  };
}

export async function expireOverdueInvestigations(gameId: string): Promise<number> {
  const admin = createSupabaseAdminClient();
  const { data: game } = await admin
    .from("game_sessions")
    .select("status")
    .eq("id", gameId)
    .maybeSingle();

  if (!game) return 0;
  const status = game.status as GameStatus;
  if (status !== "active" && status !== "final_round") {
    return 0;
  }

  const nowIso = new Date().toISOString();
  const { data: overdueRows } = await admin
    .from("investigations")
    .select("id, report_id, manager_id")
    .eq("game_id", gameId)
    .eq("status", "active")
    .lt("deadline_at", nowIso);

  if (!overdueRows || overdueRows.length === 0) {
    return 0;
  }

  const { scoring } = await loadScoringConfig(gameId);
  const penalty = scoring.manager_expired_case;
  let expiredCount = 0;

  for (const inv of overdueRows) {
    const { data: marked } = await admin
      .from("investigations")
      .update({
        status: "expired",
        decision: "unresolved",
        decision_reason: "Investigation deadline elapsed before a verdict was submitted.",
        completed_at: nowIso,
        remaining_seconds_at_pause: null,
      })
      .eq("id", inv.id)
      .eq("status", "active")
      .select("id")
      .maybeSingle();

    if (!marked) continue;
    expiredCount += 1;

    await admin
      .from("reports")
      .update({ status: "expired" })
      .eq("id", inv.report_id)
      .in("status", ["open", "claimed"]);

    if (penalty !== 0) {
      const { error: txErr } = await admin.from("balance_transactions").insert({
        game_id: gameId,
        player_id: inv.manager_id,
        amount: penalty,
        transaction_type: "investigation_outcome",
        reason: "Investigation timer expired before verdict",
        idempotency_key: `investigation_expired:${gameId}:${inv.id}`,
      });
      if (txErr && txErr.code !== "23505") {
        console.error("[Investigation Expiry Ledger Error]", txErr);
      }
    }

    await Promise.all([
      admin.from("notifications").insert({
        game_id: gameId,
        recipient_id: inv.manager_id,
        notification_type: "investigation_expired",
        title: "Investigation Expired",
        message: "Your active case ran out of time and closed as unresolved.",
        metadata: { investigation_id: inv.id, report_id: inv.report_id },
      }),
      admin.from("game_audit_logs").insert({
        game_id: gameId,
        actor_player_id: inv.manager_id,
        event_type: "investigation_expired",
        event_data: {
          investigation_id: inv.id,
          report_id: inv.report_id,
          officer_penalty: penalty,
        },
      }),
    ]);
  }

  if (expiredCount > 0) {
    await syncPublicBoardCounters(gameId);
  }

  return expiredCount;
}

async function resolveAnonMap(playerIds: string[]): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(playerIds.filter(Boolean)));
  const result = new Map<string, string>();
  if (uniqueIds.length === 0) return result;

  const admin = createSupabaseAdminClient();
  const { data: players } = await admin
    .from("game_players")
    .select("id, profile_id")
    .in("id", uniqueIds);

  const profileIds = Array.from(new Set((players ?? []).map((p) => p.profile_id)));
  if (profileIds.length === 0) return result;

  const { data: profiles } = await admin
    .from("profiles")
    .select("id, anonymous_player_id")
    .in("id", profileIds);

  const anonByProfile = new Map<string, string>();
  (profiles ?? []).forEach((p) => anonByProfile.set(p.id, p.anonymous_player_id));

  (players ?? []).forEach((p) => {
    result.set(p.id, anonByProfile.get(p.profile_id) ?? "UNKNOWN");
  });

  return result;
}

export async function getInvestigationDetail(
  ctx: AuthContext,
  investigationId: string
): Promise<ActiveInvestigationDetail> {
  const officer = ctx.activePlayer!;
  await expireOverdueInvestigations(officer.gameId);

  const admin = createSupabaseAdminClient();
  const { data: inv, error: invError } = await admin
    .from("investigations")
    .select(
      "id, game_id, report_id, manager_id, status, claimed_at, deadline_at, remaining_seconds_at_pause, decision, decision_reason, evidence_refs, completed_at"
    )
    .eq("id", investigationId)
    .eq("game_id", officer.gameId)
    .eq("manager_id", officer.playerId)
    .maybeSingle();

  if (invError || !inv) {
    throw new AppError("Investigation not found or not assigned to you.", 404);
  }

  const { data: report, error: reportError } = await admin
    .from("reports")
    .select(
      "id, case_code, reporter_id, reported_player_id, related_task_id, reason_category, reason, submitted_at"
    )
    .eq("id", inv.report_id)
    .eq("game_id", officer.gameId)
    .maybeSingle();

  if (reportError || !report) {
    throw new AppError("Associated report record not found.", 404);
  }

  const [
    anonMap,
    { data: suspectPlayer },
    { data: suspectBalance },
    { data: suspectAssignments },
    { data: suspectAccessLogs },
    relatedTaskResp,
    { data: scopedEvidence },
    taskEvidenceLinksResp,
  ] = await Promise.all([
    resolveAnonMap([report.reporter_id, report.reported_player_id]),
    admin
      .from("game_players")
      .select("status")
      .eq("id", report.reported_player_id)
      .eq("game_id", officer.gameId)
      .maybeSingle(),
    admin
      .from("player_balances")
      .select("current_balance")
      .eq("game_id", officer.gameId)
      .eq("player_id", report.reported_player_id)
      .maybeSingle(),
    admin
      .from("task_assignments")
      .select("task_id, status, submitted_action, submitted_at")
      .eq("recipient_id", report.reported_player_id)
      .order("assigned_at", { ascending: false }),
    admin
      .from("evidence_access_logs")
      .select("task_id, evidence_id")
      .eq("game_id", officer.gameId)
      .eq("player_id", report.reported_player_id),
    report.related_task_id
      ? admin
          .from("tasks")
          .select("id, title, description, sender_display, round_number")
          .eq("id", report.related_task_id)
          .eq("game_id", officer.gameId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("evidence_records")
      .select("id, ref_code, evidence_type, title, access_scope, content")
      .eq("game_id", officer.gameId)
      .in("access_scope", ["game_wide", "investigation_only"])
      .order("ref_code", { ascending: true }),
    report.related_task_id
      ? admin
          .from("task_evidence")
          .select("evidence_id")
          .eq("task_id", report.related_task_id)
      : Promise.resolve({ data: [] as { evidence_id: string }[] }),
  ]);

  const evidenceMap = new Map<string, CaseEvidenceItem>();
  (scopedEvidence ?? []).forEach((ev) => {
    evidenceMap.set(ev.id, {
      id: ev.id,
      refCode: ev.ref_code,
      evidenceType: ev.evidence_type as EvidenceType,
      title: ev.title,
      accessScope: ev.access_scope as CaseEvidenceItem["accessScope"],
      content: (ev.content ?? {}) as Record<string, unknown>,
    });
  });

  const linkedIds = (taskEvidenceLinksResp.data ?? []).map((l) => l.evidence_id);
  if (linkedIds.length > 0) {
    const { data: linkedEvRows } = await admin
      .from("evidence_records")
      .select("id, ref_code, evidence_type, title, access_scope, content")
      .eq("game_id", officer.gameId)
      .in("id", linkedIds);

    (linkedEvRows ?? []).forEach((ev) => {
      if (!evidenceMap.has(ev.id)) {
        evidenceMap.set(ev.id, {
          id: ev.id,
          refCode: ev.ref_code,
          evidenceType: ev.evidence_type as EvidenceType,
          title: ev.title,
          accessScope: ev.access_scope as CaseEvidenceItem["accessScope"],
          content: (ev.content ?? {}) as Record<string, unknown>,
        });
      }
    });
  }

  const assignmentRows = suspectAssignments ?? [];
  const taskIds = Array.from(new Set(assignmentRows.map((a) => a.task_id)));
  const taskMetaById = new Map<string, { title: string; roundNumber: number }>();

  if (taskIds.length > 0) {
    const { data: taskRows } = await admin
      .from("tasks")
      .select("id, title, round_number")
      .eq("game_id", officer.gameId)
      .in("id", taskIds);

    (taskRows ?? []).forEach((t) =>
      taskMetaById.set(t.id, { title: t.title, roundNumber: t.round_number })
    );
  }

  const viewedPerTask = new Map<string, Set<string>>();
  (suspectAccessLogs ?? []).forEach((log) => {
    const set = viewedPerTask.get(log.task_id) ?? new Set<string>();
    set.add(log.evidence_id);
    viewedPerTask.set(log.task_id, set);
  });

  const recentTasks: SuspectActivityItem[] = assignmentRows.slice(0, 12).map((a) => {
    const meta = taskMetaById.get(a.task_id);
    return {
      taskId: a.task_id,
      taskTitle: meta?.title ?? "Mission",
      roundNumber: meta?.roundNumber ?? 0,
      status: a.status,
      submittedAction: a.submitted_action,
      submittedAt: a.submitted_at,
      verifiedEvidenceCount: viewedPerTask.get(a.task_id)?.size ?? 0,
    };
  });

  const relatedTask = relatedTaskResp.data
    ? {
        id: relatedTaskResp.data.id,
        title: relatedTaskResp.data.title,
        description: relatedTaskResp.data.description,
        senderDisplay: relatedTaskResp.data.sender_display,
        roundNumber: relatedTaskResp.data.round_number,
      }
    : null;

  const refsRaw = Array.isArray(inv.evidence_refs) ? inv.evidence_refs : [];

  return {
    investigationId: inv.id,
    reportId: report.id,
    caseCode: report.case_code,
    status: inv.status as InvestigationStatus,
    claimedAt: inv.claimed_at,
    deadlineAt: inv.deadline_at,
    remainingSecondsAtPause: inv.remaining_seconds_at_pause,
    decision: (inv.decision ?? null) as InvestigationDecision | null,
    decisionReason: inv.decision_reason,
    evidenceRefs: refsRaw.filter((x): x is string => typeof x === "string"),
    completedAt: inv.completed_at,
    report: {
      reporterAnonymousId: anonMap.get(report.reporter_id) ?? "UNKNOWN",
      reportedAnonymousId: anonMap.get(report.reported_player_id) ?? "UNKNOWN",
      reportedStatus: (suspectPlayer?.status ?? "active") as PlayerStatus,
      reportedBalance: suspectBalance?.current_balance ?? 0,
      reasonCategory: report.reason_category,
      reason: report.reason,
      submittedAt: report.submitted_at,
      relatedTask,
    },
    suspectTelemetry: {
      totalAssigned: assignmentRows.length,
      submittedCount: assignmentRows.filter((a) => a.status === "submitted").length,
      ignoredCount: assignmentRows.filter((a) => a.status === "ignored").length,
      evidenceViewedCount: (suspectAccessLogs ?? []).length,
      recentTasks,
    },
    evidence: Array.from(evidenceMap.values()).sort((a, b) =>
      a.refCode.localeCompare(b.refCode)
    ),
  };
}

export async function getSecurityConsolePayload(
  ctx: AuthContext
): Promise<SecurityConsolePayload> {
  const officer = ctx.activePlayer!;
  const expiredNowCount = await expireOverdueInvestigations(officer.gameId);

  const admin = createSupabaseAdminClient();
  const [
    { data: gameRow, error: gameError },
    { data: officerRow, error: officerError },
    { data: balanceRow },
    { investigationDurationSeconds },
    { data: reportRows, error: reportError },
    { data: invRows },
    { count: pendingBribesCount },
  ] = await Promise.all([
    admin
      .from("game_sessions")
      .select(
        "id, game_name, status, current_round, master_ends_at, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds"
      )
      .eq("id", officer.gameId)
      .maybeSingle(),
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
    loadScoringConfig(officer.gameId),
    admin
      .from("reports")
      .select(
        "id, case_code, reporter_id, reported_player_id, related_task_id, reason_category, reason, status, submitted_at"
      )
      .eq("game_id", officer.gameId)
      .order("submitted_at", { ascending: true }),
    admin
      .from("investigations")
      .select("id, report_id, manager_id, status, decision, deadline_at, remaining_seconds_at_pause")
      .eq("game_id", officer.gameId),
    admin
      .from("bribe_offers")
      .select("id", { count: "exact", head: true })
      .eq("game_id", officer.gameId)
      .eq("manager_id", officer.playerId)
      .eq("status", "pending"),
  ]);

  if (gameError || !gameRow || officerError || !officerRow) {
    throw new AppError("Unable to load Security Console.", 404);
  }
  if (reportError) {
    throw new AppError("Unable to load report queue.", 500);
  }

  const reports = reportRows ?? [];
  const allPlayerIds = reports.flatMap((r) => [r.reporter_id, r.reported_player_id]);
  const relatedTaskIds = Array.from(
    new Set(reports.map((r) => r.related_task_id).filter((id): id is string => Boolean(id)))
  );

  const [anonMap, tasksResp] = await Promise.all([
    resolveAnonMap(allPlayerIds),
    relatedTaskIds.length > 0
      ? admin
          .from("tasks")
          .select("id, title")
          .eq("game_id", officer.gameId)
          .in("id", relatedTaskIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
  ]);

  const taskTitleById = new Map<string, string>();
  (tasksResp.data ?? []).forEach((t) => taskTitleById.set(t.id, t.title));

  const invByReport = new Map<
    string,
    {
      id: string;
      manager_id: string;
      status: InvestigationStatus;
      decision: InvestigationDecision | null;
      deadline_at: string;
      remaining_seconds_at_pause: number | null;
    }
  >();
  let myActiveInvId: string | null = null;

  (invRows ?? []).forEach((inv) => {
    invByReport.set(inv.report_id, {
      id: inv.id,
      manager_id: inv.manager_id,
      status: inv.status as InvestigationStatus,
      decision: (inv.decision ?? null) as InvestigationDecision | null,
      deadline_at: inv.deadline_at,
      remaining_seconds_at_pause: inv.remaining_seconds_at_pause,
    });
    if (inv.manager_id === officer.playerId && inv.status === "active") {
      myActiveInvId = inv.id;
    }
  });

  const queueItems: QueueReportItem[] = reports.map((r) => {
    const inv = invByReport.get(r.id);
    return {
      id: r.id,
      caseCode: r.case_code,
      reporterAnonymousId: anonMap.get(r.reporter_id) ?? "UNKNOWN",
      reportedAnonymousId: anonMap.get(r.reported_player_id) ?? "UNKNOWN",
      relatedTaskId: r.related_task_id,
      relatedTaskTitle: r.related_task_id ? (taskTitleById.get(r.related_task_id) ?? null) : null,
      reasonCategory: r.reason_category,
      reason: r.reason,
      status: r.status as ReportStatus,
      submittedAt: r.submitted_at,
      conflictOfInterest:
        r.reporter_id === officer.playerId || r.reported_player_id === officer.playerId,
      claimedByMe: inv ? inv.manager_id === officer.playerId : false,
      investigationId: inv?.id ?? null,
      investigationStatus: inv?.status ?? null,
      investigationDecision: inv?.decision ?? null,
      deadlineAt: inv?.deadline_at ?? null,
      remainingSecondsAtPause: inv?.remaining_seconds_at_pause ?? null,
    };
  });

  const activeInvestigation = myActiveInvId
    ? await getInvestigationDetail(ctx, myActiveInvId)
    : null;

  return {
    game: {
      id: gameRow.id,
      name: gameRow.game_name,
      status: gameRow.status as GameStatus,
      currentRound: gameRow.current_round,
      investigationDurationSeconds,
      masterEndsAt: gameRow.master_ends_at,
      roundEndsAt: gameRow.round_ends_at,
      finalRoundEndsAt: gameRow.final_round_ends_at,
      remainingGameSeconds: gameRow.remaining_game_seconds,
      remainingRoundSeconds: gameRow.remaining_round_seconds,
    },
    officer: {
      playerId: officer.playerId,
      anonymousPlayerId: ctx.profile.anonymousPlayerId,
      status: officerRow.status as PlayerStatus,
      currentBalance: balanceRow?.current_balance ?? 0,
    },
    activeInvestigation,
    openQueue: queueItems.filter((q) => q.status === "open"),
    claimedQueue: queueItems.filter((q) => q.status === "claimed"),
    history: queueItems
      .filter((q) => q.status === "closed" || q.status === "expired")
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    expiredNowCount,
    pendingBribesCount: pendingBribesCount ?? 0,
  };
}

export async function claimReportCase(
  ctx: AuthContext,
  reportId: string
): Promise<ActiveInvestigationDetail> {
  const officer = ctx.activePlayer!;
  await expireOverdueInvestigations(officer.gameId);

  const admin = createSupabaseAdminClient();
  const [{ data: gameRow }, { data: officerRow }, { data: existingActive }, { data: reportRow }, { investigationDurationSeconds }] =
    await Promise.all([
      admin.from("game_sessions").select("status").eq("id", officer.gameId).maybeSingle(),
      admin
        .from("game_players")
        .select("status")
        .eq("id", officer.playerId)
        .eq("game_id", officer.gameId)
        .maybeSingle(),
      admin
        .from("investigations")
        .select("id")
        .eq("game_id", officer.gameId)
        .eq("manager_id", officer.playerId)
        .eq("status", "active")
        .maybeSingle(),
      admin
        .from("reports")
        .select("id, case_code, reporter_id, reported_player_id, status")
        .eq("id", reportId)
        .eq("game_id", officer.gameId)
        .maybeSingle(),
      loadScoringConfig(officer.gameId),
    ]);

  if (!gameRow || !officerRow) {
    throw new AppError("Session not found.", 404);
  }
  const gameStatus = gameRow.status as GameStatus;
  if (gameStatus === "paused") {
    throw new AppError("Cannot claim cases while the simulation is paused.", 409);
  }
  if (gameStatus !== "active" && gameStatus !== "final_round") {
    throw new AppError("Cases can only be claimed while the game is active.", 409);
  }
  if (officerRow.status !== "active") {
    throw new AppError("Only active Security Officers can claim cases.", 403);
  }
  if (existingActive) {
    throw new AppError(
      "Finish your active investigation before claiming another case.",
      409
    );
  }
  if (!reportRow) {
    throw new AppError("Report not found in this game.", 404);
  }
  if (
    reportRow.reporter_id === officer.playerId ||
    reportRow.reported_player_id === officer.playerId
  ) {
    throw new AppError(
      "Conflict of interest: you cannot investigate a case involving your own account.",
      403
    );
  }
  if (reportRow.status !== "open") {
    throw new AppError("This report has already been claimed or closed.", 409);
  }

  // Atomic conditional claim on reports.status = 'open'
  const { data: claimedReport, error: claimError } = await admin
    .from("reports")
    .update({ status: "claimed" })
    .eq("id", reportId)
    .eq("game_id", officer.gameId)
    .eq("status", "open")
    .select("id")
    .maybeSingle();

  if (claimError) {
    throw new AppError("Failed to claim report.", 500);
  }
  if (!claimedReport) {
    throw new AppError("Another Security Officer just claimed this report.", 409);
  }

  const nowDate = new Date();
  const deadlineAt = new Date(
    nowDate.getTime() + investigationDurationSeconds * 1000
  ).toISOString();

  const { data: inv, error: invError } = await admin
    .from("investigations")
    .insert({
      game_id: officer.gameId,
      report_id: reportId,
      manager_id: officer.playerId,
      status: "active",
      claimed_at: nowDate.toISOString(),
      deadline_at: deadlineAt,
      evidence_refs: [],
    })
    .select("id")
    .single();

  if (invError || !inv) {
    await admin
      .from("reports")
      .update({ status: "open" })
      .eq("id", reportId)
      .eq("status", "claimed");
    if (invError?.code === "23505") {
      throw new AppError("Another Security Officer already claimed this report.", 409);
    }
    throw new AppError("Failed to open investigation workspace.", 500);
  }

  await Promise.all([
    admin.from("notifications").insert({
      game_id: officer.gameId,
      recipient_id: reportRow.reporter_id,
      notification_type: "report_claimed",
      title: `Case ${reportRow.case_code} Under Review`,
      message: "A Security Officer has claimed your report and is inspecting evidence.",
      metadata: { report_id: reportId, case_code: reportRow.case_code },
    }),
    admin.from("game_audit_logs").insert({
      game_id: officer.gameId,
      actor_profile_id: ctx.profile.id,
      actor_player_id: officer.playerId,
      event_type: "investigation_claimed",
      event_data: {
        investigation_id: inv.id,
        report_id: reportId,
        case_code: reportRow.case_code,
        deadline_at: deadlineAt,
      },
    }),
  ]);

  return getInvestigationDetail(ctx, inv.id);
}

export async function decideInvestigationCase(
  ctx: AuthContext,
  investigationId: string,
  input: DecideInvestigationInput
): Promise<VerdictResult> {
  const officer = ctx.activePlayer!;
  await expireOverdueInvestigations(officer.gameId);

  const admin = createSupabaseAdminClient();
  const [{ data: gameRow }, { data: officerRow }, { data: invRow }, { scoring }] =
    await Promise.all([
      admin.from("game_sessions").select("status").eq("id", officer.gameId).maybeSingle(),
      admin
        .from("game_players")
        .select("status")
        .eq("id", officer.playerId)
        .eq("game_id", officer.gameId)
        .maybeSingle(),
      admin
        .from("investigations")
        .select("id, report_id, manager_id, status, deadline_at")
        .eq("id", investigationId)
        .eq("game_id", officer.gameId)
        .eq("manager_id", officer.playerId)
        .maybeSingle(),
      loadScoringConfig(officer.gameId),
    ]);

  if (!gameRow || !officerRow) {
    throw new AppError("Session not found.", 404);
  }
  const gameStatus = gameRow.status as GameStatus;
  if (gameStatus === "paused") {
    throw new AppError("Verdicts cannot be submitted while the simulation is paused.", 409);
  }
  if (gameStatus !== "active" && gameStatus !== "final_round") {
    throw new AppError("Verdicts are closed because the game is not active.", 409);
  }
  if (officerRow.status !== "active") {
    throw new AppError("Only active Security Officers can submit verdicts.", 403);
  }
  if (!invRow) {
    throw new AppError("Investigation not found or not assigned to you.", 404);
  }
  if (invRow.status === "expired") {
    throw new AppError("This investigation expired before a verdict could be submitted.", 409);
  }
  if (invRow.status !== "active") {
    throw new AppError("This investigation is already closed.", 409);
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  if (nowDate.getTime() > Date.parse(invRow.deadline_at)) {
    await expireOverdueInvestigations(officer.gameId);
    throw new AppError("Investigation deadline elapsed — case marked expired.", 409);
  }

  const cleanRefs = Array.from(
    new Set(input.evidenceRefs.map((ref) => ref.trim().toUpperCase()).filter(Boolean))
  );

  // Atomic state lock preventing double verdicts
  const { data: lockedInv, error: lockError } = await admin
    .from("investigations")
    .update({
      status: "completed",
      decision: input.decision,
      decision_reason: input.decisionReason,
      evidence_refs: cleanRefs,
      completed_at: nowIso,
      remaining_seconds_at_pause: null,
    })
    .eq("id", investigationId)
    .eq("manager_id", officer.playerId)
    .eq("status", "active")
    .select("id")
    .maybeSingle();

  if (lockError) {
    throw new AppError("Failed to record investigation verdict.", 500);
  }
  if (!lockedInv) {
    throw new AppError("Investigation was already finalized or expired.", 409);
  }

  const { data: reportRow } = await admin
    .from("reports")
    .select("id, case_code, reporter_id, reported_player_id")
    .eq("id", invRow.report_id)
    .eq("game_id", officer.gameId)
    .single();

  const { data: targetRow } = await admin
    .from("game_players")
    .select("id, player_role, status")
    .eq("id", reportRow!.reported_player_id)
    .eq("game_id", officer.gameId)
    .single();

  const isActualScammer = targetRow!.player_role === "scammer";

  let targetNewStatus: PlayerStatus = targetRow!.status as PlayerStatus;
  let officerDelta = 0;
  let reporterDelta = 0;
  let outcomeLabel = "";

  if (input.decision === "substantiated" && isActualScammer) {
    targetNewStatus = "neutralised";
    officerDelta = scoring.manager_confirm_scammer;
    reporterDelta = scoring.report_substantiated;
    outcomeLabel = "Confirmed Impostor Neutralised";
  } else if (input.decision === "substantiated" && !isActualScammer) {
    targetNewStatus = "restricted";
    officerDelta = scoring.manager_wrong_restrict;
    reporterDelta = scoring.report_dismissed;
    outcomeLabel = "Wrongful Restriction Penalty";
  } else if (input.decision === "dismissed" && !isActualScammer) {
    officerDelta = scoring.manager_dismiss_false;
    reporterDelta = scoring.report_dismissed;
    outcomeLabel = "False Report Dismissed";
  } else {
    officerDelta = scoring.manager_wrong_dismiss;
    reporterDelta = 0; // Avoid leaking suspect role or penalizing a valid reporter
    outcomeLabel = "Missed Threat Penalty";
  }

  const updates: PromiseLike<unknown>[] = [
    admin
      .from("reports")
      .update({ status: "closed" })
      .eq("id", reportRow!.id)
      .eq("game_id", officer.gameId),
  ];

  if (targetNewStatus !== targetRow!.status) {
    updates.push(
      admin
        .from("game_players")
        .update({ status: targetNewStatus })
        .eq("id", targetRow!.id)
        .eq("game_id", officer.gameId)
    );
  }

  const transactions: {
    game_id: string;
    player_id: string;
    amount: number;
    transaction_type: "investigation_outcome" | "report_outcome";
    reason: string;
    idempotency_key: string;
  }[] = [];

  if (officerDelta !== 0) {
    transactions.push({
      game_id: officer.gameId,
      player_id: officer.playerId,
      amount: officerDelta,
      transaction_type: "investigation_outcome",
      reason: `Case ${reportRow!.case_code} verdict: ${outcomeLabel}`,
      idempotency_key: `investigation_verdict:${officer.gameId}:${investigationId}`,
    });
  }

  if (reporterDelta !== 0) {
    transactions.push({
      game_id: officer.gameId,
      player_id: reportRow!.reporter_id,
      amount: reporterDelta,
      transaction_type: "report_outcome",
      reason: `Report ${reportRow!.case_code} closed (${input.decision})`,
      idempotency_key: `report_verdict:${officer.gameId}:${reportRow!.id}`,
    });
  }

  if (transactions.length > 0) {
    const { error: txErr } = await admin.from("balance_transactions").insert(transactions);
    if (txErr && txErr.code !== "23505") {
      console.error("[Investigation Verdict Ledger Error]", txErr);
    }
  }

  const notifications = [
    {
      game_id: officer.gameId,
      recipient_id: reportRow!.reporter_id,
      notification_type: "report_closed",
      title: `Case ${reportRow!.case_code} Closed`,
      message:
        input.decision === "substantiated"
          ? "Security has reviewed and actioned your report."
          : "Security has reviewed and closed your report.",
      metadata: { report_id: reportRow!.id, case_code: reportRow!.case_code },
    },
  ];

  if (targetNewStatus === "neutralised") {
    notifications.push({
      game_id: officer.gameId,
      recipient_id: targetRow!.id,
      notification_type: "account_neutralised",
      title: "Terminal Neutralised",
      message: `Following Security review of ${reportRow!.case_code}, your terminal has been neutralised from active play.`,
      metadata: { report_id: reportRow!.id, case_code: reportRow!.case_code },
    });
  } else if (targetNewStatus === "restricted") {
    notifications.push({
      game_id: officer.gameId,
      recipient_id: targetRow!.id,
      notification_type: "account_restricted",
      title: "Terminal Restricted",
      message: `Following Security review of ${reportRow!.case_code}, your terminal is temporarily restricted.`,
      metadata: { report_id: reportRow!.id, case_code: reportRow!.case_code },
    });
  }

  updates.push(admin.from("notifications").insert(notifications));
  updates.push(
    admin.from("game_audit_logs").insert({
      game_id: officer.gameId,
      actor_profile_id: ctx.profile.id,
      actor_player_id: officer.playerId,
      event_type: "investigation_decided",
      event_data: {
        investigation_id: investigationId,
        report_id: reportRow!.id,
        case_code: reportRow!.case_code,
        decision: input.decision,
        is_actual_scammer: isActualScammer,
        target_new_status: targetNewStatus,
        officer_delta: officerDelta,
        reporter_delta: reporterDelta,
        evidence_refs: cleanRefs,
      },
    })
  );

  await Promise.all(updates);
  await syncPublicBoardCounters(officer.gameId);

  const { data: officerBalance } = await admin
    .from("player_balances")
    .select("current_balance")
    .eq("game_id", officer.gameId)
    .eq("player_id", officer.playerId)
    .maybeSingle();

  return {
    investigationId,
    reportId: reportRow!.id,
    caseCode: reportRow!.case_code,
    decision: input.decision,
    outcomeLabel,
    officerScoreDelta: officerDelta,
    newOfficerBalance: officerBalance?.current_balance ?? 0,
    completedAt: nowIso,
  };
}