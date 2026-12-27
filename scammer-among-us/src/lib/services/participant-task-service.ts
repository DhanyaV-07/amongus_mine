import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { syncPublicBoardCounters } from "@/lib/services/host-service";
import { DEFAULT_SCORING } from "@/constants/game-defaults";
import type { AuthContext } from "@/lib/auth/session";
import type {
  EvidenceType,
  GameStatus,
  PlayerStatus,
  ScoringConfiguration,
  TaskAction,
  TaskCategory,
} from "@/types/game";

export type AssignmentStatus = "assigned" | "submitted" | "ignored" | "invalidated";

export interface ParticipantTaskFeedback {
  expectedAction: TaskAction;
  isCorrect: boolean;
  scoreAwarded: number;
  researchBonusAwarded: boolean;
  feedbackExplanation: string;
  learningNote: string;
  evidencePathHint: string;
}

export interface ParticipantTaskItem {
  assignmentId: string;
  taskId: string;
  title: string;
  description: string;
  senderDisplay: string;
  availableActions: TaskAction[];
  mandatory: boolean;
  roundNumber: number;
  status: AssignmentStatus;
  assignedAt: string;
  deadlineAt: string;
  remainingSecondsAtPause: number | null;
  submittedAction: TaskAction | null;
  submittedAt: string | null;
  accessibleEvidenceCount: number;
  verifiedEvidenceCount: number;
  hasViewedEvidence: boolean;
  feedback: ParticipantTaskFeedback | null;
}

export interface ParticipantTasksPayload {
  game: {
    id: string;
    name: string;
    status: GameStatus;
    currentRound: number;
    masterEndsAt: string | null;
    roundEndsAt: string | null;
    finalRoundEndsAt: string | null;
    remainingGameSeconds: number | null;
    remainingRoundSeconds: number | null;
  };
  player: {
    playerId: string;
    anonymousPlayerId: string;
    status: PlayerStatus;
    currentBalance: number;
    targetBalance: number;
    reportUsed: boolean;
  };
  assignments: ParticipantTaskItem[];
}

export interface ParticipantEvidenceListItem {
  id: string;
  refCode: string;
  evidenceType: EvidenceType;
  title: string;
  accessScope: "task_linked" | "game_wide";
  viewed: boolean;
}

export interface ParticipantEvidenceViewResult {
  assignmentId: string;
  taskId: string;
  recordedAccess: boolean;
  alreadyViewed: boolean;
  evidence: {
    id: string;
    refCode: string;
    evidenceType: EvidenceType;
    title: string;
    accessScope: "task_linked" | "game_wide";
    content: Record<string, unknown>;
  };
}

export interface SubmitTaskResult {
  assignmentId: string;
  taskId: string;
  submittedAction: TaskAction;
  isCorrect: boolean;
  scoreAwarded: number;
  researchBonusAwarded: boolean;
  researchBonusAmount: number;
  totalDelta: number;
  newBalance: number;
  feedback: ParticipantTaskFeedback;
}

interface AssignmentRow {
  id: string;
  task_id: string;
  recipient_id: string;
  assigned_at: string;
  deadline_at: string;
  remaining_seconds_at_pause: number | null;
  status: AssignmentStatus;
  submitted_action: TaskAction | null;
  submitted_at: string | null;
  score_awarded: number | null;
  research_bonus_awarded: boolean;
  feedback_released_at: string | null;
}

interface SafeTaskRow {
  id: string;
  game_id: string;
  title: string;
  description: string;
  sender_display: string;
  available_actions: TaskAction[] | null;
  mandatory: boolean;
  round_number: number;
  status: string;
}

interface AnswerKeyRow {
  task_id: string;
  task_category: TaskCategory;
  expected_action: TaskAction;
  scoring_configuration: Record<string, unknown> | null;
  feedback_explanation: string;
  learning_note: string;
  evidence_path_hint: string;
}

interface EvidenceRow {
  id: string;
  game_id: string;
  ref_code: string;
  evidence_type: EvidenceType;
  title: string;
  access_scope: "task_linked" | "investigation_only" | "game_wide";
  content: Record<string, unknown> | null;
}

function getNumericOverride(
  overrides: Record<string, unknown> | null | undefined,
  key: "correct" | "incorrect" | "decline"
): number | undefined {
  if (!overrides) return undefined;
  const val = overrides[key];
  return typeof val === "number" && Number.isFinite(val) ? Math.trunc(val) : undefined;
}

function evaluateDecision(
  category: TaskCategory,
  expectedAction: TaskAction,
  availableActions: TaskAction[],
  submittedAction: TaskAction,
  overrides: Record<string, unknown> | null,
  scoring: ScoringConfiguration
): { isCorrect: boolean; baseScore: number } {
  const correctOverride = getNumericOverride(overrides, "correct");
  const incorrectOverride = getNumericOverride(overrides, "incorrect");
  const declineOverride = getNumericOverride(overrides, "decline");

  if (category === "L1") {
    const isCorrect = submittedAction === expectedAction;
    return {
      isCorrect,
      baseScore: isCorrect
        ? (correctOverride ?? scoring.l1_correct)
        : (incorrectOverride ?? scoring.incorrect_decision),
    };
  }

  if (category === "L2") {
    const isCorrect = submittedAction === expectedAction;
    return {
      isCorrect,
      baseScore: isCorrect
        ? (correctOverride ?? scoring.l2_correct)
        : (incorrectOverride ?? scoring.incorrect_decision),
    };
  }

  if (category === "L3") {
    const isCautiousExpected =
      expectedAction === "request_clarification" || expectedAction === "keep_pending";
    const isCautiousChosen =
      submittedAction === "request_clarification" || submittedAction === "keep_pending";
    const isCorrect =
      submittedAction === expectedAction ||
      (isCautiousExpected && isCautiousChosen && availableActions.includes(submittedAction));
    return {
      isCorrect,
      baseScore: isCorrect
        ? (correctOverride ?? scoring.l3_correct)
        : (incorrectOverride ?? scoring.incorrect_decision),
    };
  }

  // L4: Ordinary / optional social action
  if (submittedAction === expectedAction) {
    return {
      isCorrect: true,
      baseScore: correctOverride ?? scoring.l4_join,
    };
  }
  if (submittedAction === "decline") {
    return {
      isCorrect: true,
      baseScore: declineOverride ?? scoring.l4_decline,
    };
  }
  return {
    isCorrect: false,
    baseScore: incorrectOverride ?? scoring.incorrect_decision,
  };
}

async function loadAccessibleEvidenceForTask(
  gameId: string,
  taskId: string
): Promise<EvidenceRow[]> {
  const admin = createSupabaseAdminClient();

  const [{ data: linkRows }, { data: gameWideRows }] = await Promise.all([
    admin.from("task_evidence").select("evidence_id").eq("task_id", taskId),
    admin
      .from("evidence_records")
      .select("id, game_id, ref_code, evidence_type, title, access_scope, content")
      .eq("game_id", gameId)
      .eq("access_scope", "game_wide"),
  ]);

  const linkedIds = (linkRows ?? []).map((l) => l.evidence_id);
  let linkedRecords: EvidenceRow[] = [];

  if (linkedIds.length > 0) {
    const { data: evData } = await admin
      .from("evidence_records")
      .select("id, game_id, ref_code, evidence_type, title, access_scope, content")
      .eq("game_id", gameId)
      .in("id", linkedIds)
      .in("access_scope", ["task_linked", "game_wide"]);

    linkedRecords = (evData ?? []) as EvidenceRow[];
  }

  const deduped = new Map<string, EvidenceRow>();
  for (const row of linkedRecords) {
    deduped.set(row.id, row);
  }
  for (const row of (gameWideRows ?? []) as EvidenceRow[]) {
    if (!deduped.has(row.id)) {
      deduped.set(row.id, row);
    }
  }

  return Array.from(deduped.values()).sort((a, b) => a.ref_code.localeCompare(b.ref_code));
}

async function loadOwnedAssignment(
  ctx: AuthContext,
  assignmentId: string
): Promise<{
  assignment: AssignmentRow;
  task: SafeTaskRow;
  gameStatus: GameStatus;
}> {
  const player = ctx.activePlayer!;
  const admin = createSupabaseAdminClient();

  const { data: assignmentData, error: assignError } = await admin
    .from("task_assignments")
    .select(
      "id, task_id, recipient_id, assigned_at, deadline_at, remaining_seconds_at_pause, status, submitted_action, submitted_at, score_awarded, research_bonus_awarded, feedback_released_at"
    )
    .eq("id", assignmentId)
    .eq("recipient_id", player.playerId)
    .maybeSingle();

  if (assignError || !assignmentData) {
    throw new AppError("Assigned task not found.", 404);
  }

  const assignment = assignmentData as AssignmentRow;

  const [{ data: taskData, error: taskError }, { data: gameData, error: gameError }] =
    await Promise.all([
      admin
        .from("tasks")
        .select(
          "id, game_id, title, description, sender_display, available_actions, mandatory, round_number, status"
        )
        .eq("id", assignment.task_id)
        .eq("game_id", player.gameId)
        .maybeSingle(),
      admin.from("game_sessions").select("status").eq("id", player.gameId).maybeSingle(),
    ]);

  if (taskError || !taskData || gameError || !gameData) {
    throw new AppError("Assigned task not found.", 404);
  }

  return {
    assignment,
    task: taskData as SafeTaskRow,
    gameStatus: gameData.status as GameStatus,
  };
}

export async function listParticipantTasks(ctx: AuthContext): Promise<ParticipantTasksPayload> {
  const player = ctx.activePlayer!;
  const admin = createSupabaseAdminClient();

  const [{ data: gameData, error: gameError }, { data: balanceRow }, { data: assignmentsData, error: assignError }] =
    await Promise.all([
      admin
        .from("game_sessions")
        .select(
          "id, game_name, status, current_round, master_ends_at, round_ends_at, final_round_ends_at, remaining_game_seconds, remaining_round_seconds"
        )
        .eq("id", player.gameId)
        .maybeSingle(),
      admin
        .from("player_balances")
        .select("current_balance")
        .eq("game_id", player.gameId)
        .eq("player_id", player.playerId)
        .maybeSingle(),
      admin
        .from("task_assignments")
        .select(
          "id, task_id, recipient_id, assigned_at, deadline_at, remaining_seconds_at_pause, status, submitted_action, submitted_at, score_awarded, research_bonus_awarded, feedback_released_at"
        )
        .eq("recipient_id", player.playerId),
    ]);

  if (gameError || !gameData) {
    throw new AppError("Game session not found.", 404);
  }
  if (assignError) {
    throw new AppError("Failed to load assigned tasks.", 500);
  }

  const assignments = (assignmentsData ?? []) as AssignmentRow[];
  const taskIds = Array.from(new Set(assignments.map((a) => a.task_id)));

  const taskById = new Map<string, SafeTaskRow>();
  const keyByTask = new Map<string, AnswerKeyRow>();
  const accessibleIdsByTask = new Map<string, Set<string>>();
  const viewedIdsByTask = new Map<string, Set<string>>();

  if (taskIds.length > 0) {
    const releasedTaskIds = assignments
      .filter((a) => a.feedback_released_at !== null)
      .map((a) => a.task_id);

    const [
      { data: taskRows },
      { data: gameWideEvidence },
      { data: taskLinks },
      { data: accessLogs },
      releasedKeysResp,
    ] = await Promise.all([
      admin
        .from("tasks")
        .select(
          "id, game_id, title, description, sender_display, available_actions, mandatory, round_number, status"
        )
        .eq("game_id", player.gameId)
        .in("id", taskIds),
      admin
        .from("evidence_records")
        .select("id")
        .eq("game_id", player.gameId)
        .eq("access_scope", "game_wide"),
      admin.from("task_evidence").select("task_id, evidence_id").in("task_id", taskIds),
      admin
        .from("evidence_access_logs")
        .select("task_id, evidence_id")
        .eq("game_id", player.gameId)
        .eq("player_id", player.playerId)
        .in("task_id", taskIds),
      releasedTaskIds.length > 0
        ? admin
            .from("task_answer_keys")
            .select(
              "task_id, task_category, expected_action, scoring_configuration, feedback_explanation, learning_note, evidence_path_hint"
            )
            .in("task_id", releasedTaskIds)
        : Promise.resolve({ data: [] as AnswerKeyRow[] }),
    ]);

    ((taskRows ?? []) as SafeTaskRow[]).forEach((t) => taskById.set(t.id, t));
    ((releasedKeysResp.data ?? []) as AnswerKeyRow[]).forEach((k) => keyByTask.set(k.task_id, k));

    const gameWideIds = (gameWideEvidence ?? []).map((ev) => ev.id);
    const linkedIds = Array.from(new Set((taskLinks ?? []).map((l) => l.evidence_id)));
    const accessibleLinkedSet = new Set<string>();

    if (linkedIds.length > 0) {
      const { data: linkedMeta } = await admin
        .from("evidence_records")
        .select("id")
        .eq("game_id", player.gameId)
        .in("id", linkedIds)
        .in("access_scope", ["task_linked", "game_wide"]);
      (linkedMeta ?? []).forEach((ev) => accessibleLinkedSet.add(ev.id));
    }

    for (const taskId of taskIds) {
      const set = new Set<string>(gameWideIds);
      (taskLinks ?? []).forEach((l) => {
        if (l.task_id === taskId && accessibleLinkedSet.has(l.evidence_id)) {
          set.add(l.evidence_id);
        }
      });
      accessibleIdsByTask.set(taskId, set);
    }

    (accessLogs ?? []).forEach((log) => {
      const accessible = accessibleIdsByTask.get(log.task_id);
      if (!accessible || !accessible.has(log.evidence_id)) return;
      const set = viewedIdsByTask.get(log.task_id) ?? new Set<string>();
      set.add(log.evidence_id);
      viewedIdsByTask.set(log.task_id, set);
    });
  }

  const items: ParticipantTaskItem[] = assignments
    .map((a) => {
      const task = taskById.get(a.task_id);
      if (!task) return null;

      const accessibleSet = accessibleIdsByTask.get(a.task_id) ?? new Set<string>();
      const viewedSet = viewedIdsByTask.get(a.task_id) ?? new Set<string>();

      let feedback: ParticipantTaskFeedback | null = null;
      if (a.feedback_released_at !== null) {
        const key = keyByTask.get(a.task_id);
        if (key) {
          const isCorrect =
            a.submitted_action !== null &&
            evaluateDecision(
              key.task_category,
              key.expected_action,
              task.available_actions ?? [],
              a.submitted_action,
              key.scoring_configuration,
              DEFAULT_SCORING
            ).isCorrect;

          feedback = {
            expectedAction: key.expected_action,
            isCorrect,
            scoreAwarded: a.score_awarded ?? 0,
            researchBonusAwarded: a.research_bonus_awarded,
            feedbackExplanation: key.feedback_explanation,
            learningNote: key.learning_note,
            evidencePathHint: key.evidence_path_hint,
          };
        }
      }

      return {
        assignmentId: a.id,
        taskId: a.task_id,
        title: task.title,
        description: task.description,
        senderDisplay: task.sender_display,
        availableActions: task.available_actions ?? [],
        mandatory: task.mandatory,
        roundNumber: task.round_number,
        status: a.status,
        assignedAt: a.assigned_at,
        deadlineAt: a.deadline_at,
        remainingSecondsAtPause: a.remaining_seconds_at_pause,
        submittedAction: a.submitted_action,
        submittedAt: a.submitted_at,
        accessibleEvidenceCount: accessibleSet.size,
        verifiedEvidenceCount: viewedSet.size,
        hasViewedEvidence: viewedSet.size > 0,
        feedback,
      };
    })
    .filter((item): item is ParticipantTaskItem => item !== null);

  items.sort((a, b) => {
    const aOpen = a.status === "assigned" ? 0 : 1;
    const bOpen = b.status === "assigned" ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    if (aOpen === 0) return a.deadlineAt.localeCompare(b.deadlineAt);
    return (b.submittedAt ?? b.assignedAt).localeCompare(a.submittedAt ?? a.assignedAt);
  });

  return {
    game: {
      id: gameData.id,
      name: gameData.game_name,
      status: gameData.status as GameStatus,
      currentRound: gameData.current_round,
      masterEndsAt: gameData.master_ends_at,
      roundEndsAt: gameData.round_ends_at,
      finalRoundEndsAt: gameData.final_round_ends_at,
      remainingGameSeconds: gameData.remaining_game_seconds,
      remainingRoundSeconds: gameData.remaining_round_seconds,
    },
    player: {
      playerId: player.playerId,
      anonymousPlayerId: ctx.profile.anonymousPlayerId,
      status: player.playerStatus,
      currentBalance: balanceRow?.current_balance ?? 0,
      targetBalance: player.targetBalance,
      reportUsed: player.reportUsed,
    },
    assignments: items,
  };
}

export async function listTaskEvidenceForParticipant(
  ctx: AuthContext,
  assignmentId: string
): Promise<{
  assignmentId: string;
  taskId: string;
  evidence: ParticipantEvidenceListItem[];
}> {
  const player = ctx.activePlayer!;
  const { task } = await loadOwnedAssignment(ctx, assignmentId);
  const admin = createSupabaseAdminClient();

  const [accessible, { data: accessLogs }] = await Promise.all([
    loadAccessibleEvidenceForTask(player.gameId, task.id),
    admin
      .from("evidence_access_logs")
      .select("evidence_id")
      .eq("game_id", player.gameId)
      .eq("player_id", player.playerId)
      .eq("task_id", task.id),
  ]);

  const viewedSet = new Set<string>((accessLogs ?? []).map((log) => log.evidence_id));

  return {
    assignmentId,
    taskId: task.id,
    evidence: accessible.map((ev) => ({
      id: ev.id,
      refCode: ev.ref_code,
      evidenceType: ev.evidence_type,
      title: ev.title,
      accessScope: ev.access_scope === "game_wide" ? "game_wide" : "task_linked",
      viewed: viewedSet.has(ev.id),
    })),
  };
}

export async function viewTaskEvidenceForParticipant(
  ctx: AuthContext,
  assignmentId: string,
  evidenceId: string
): Promise<ParticipantEvidenceViewResult> {
  const player = ctx.activePlayer!;
  const { assignment, task, gameStatus } = await loadOwnedAssignment(ctx, assignmentId);
  const accessible = await loadAccessibleEvidenceForTask(player.gameId, task.id);

  const match = accessible.find((ev) => ev.id === evidenceId);
  if (!match) {
    throw new AppError("Evidence record is not accessible for this mission.", 403);
  }

  const admin = createSupabaseAdminClient();
  const { data: existingLog } = await admin
    .from("evidence_access_logs")
    .select("id")
    .eq("game_id", player.gameId)
    .eq("player_id", player.playerId)
    .eq("task_id", task.id)
    .eq("evidence_id", evidenceId)
    .limit(1)
    .maybeSingle();

  let recordedAccess = false;
  const alreadyViewed = Boolean(existingLog);

  const canRecordResearch =
    !alreadyViewed &&
    assignment.status === "assigned" &&
    (gameStatus === "active" || gameStatus === "final_round");

  if (canRecordResearch) {
    const { error: logError } = await admin.from("evidence_access_logs").insert({
      game_id: player.gameId,
      player_id: player.playerId,
      task_id: task.id,
      evidence_id: evidenceId,
    });
    if (!logError) {
      recordedAccess = true;
    }
  }

  return {
    assignmentId,
    taskId: task.id,
    recordedAccess,
    alreadyViewed,
    evidence: {
      id: match.id,
      refCode: match.ref_code,
      evidenceType: match.evidence_type,
      title: match.title,
      accessScope: match.access_scope === "game_wide" ? "game_wide" : "task_linked",
      content: match.content ?? {},
    },
  };
}

export async function submitTaskDecision(
  ctx: AuthContext,
  assignmentId: string,
  action: TaskAction
): Promise<SubmitTaskResult> {
  const player = ctx.activePlayer!;
  const admin = createSupabaseAdminClient();
  const { assignment, task, gameStatus } = await loadOwnedAssignment(ctx, assignmentId);

  if (player.playerStatus === "neutralised") {
    throw new AppError("You have been ejected and can no longer submit missions.", 403);
  }
  if (player.playerStatus === "restricted") {
    throw new AppError("Your terminal is currently restricted pending review.", 403);
  }

  if (gameStatus === "paused") {
    throw new AppError("Game is paused. Submissions resume when the Host continues.", 409);
  }
  if (gameStatus !== "active" && gameStatus !== "final_round") {
    throw new AppError("Submissions are closed because this game is not active.", 409);
  }

  if (assignment.status !== "assigned") {
    throw new AppError("This mission has already been submitted or closed.", 409);
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const deadlineMs = Date.parse(assignment.deadline_at);
  if (!Number.isNaN(deadlineMs) && nowDate.getTime() > deadlineMs) {
    throw new AppError("The deadline for this mission has already passed.", 409);
  }

  const availableActions = task.available_actions ?? [];
  if (!availableActions.includes(action)) {
    throw new AppError("That action is not available for this mission.", 400);
  }

  const [{ data: keyData, error: keyError }, { data: settingsData }, accessibleEvidence, { data: accessLogs }] =
    await Promise.all([
      admin
        .from("task_answer_keys")
        .select(
          "task_id, task_category, expected_action, scoring_configuration, feedback_explanation, learning_note, evidence_path_hint"
        )
        .eq("task_id", task.id)
        .maybeSingle(),
      admin
        .from("game_settings")
        .select("scoring_configuration")
        .eq("game_id", player.gameId)
        .maybeSingle(),
      loadAccessibleEvidenceForTask(player.gameId, task.id),
      admin
        .from("evidence_access_logs")
        .select("evidence_id")
        .eq("game_id", player.gameId)
        .eq("player_id", player.playerId)
        .eq("task_id", task.id),
    ]);

  if (keyError || !keyData) {
    throw new AppError("Mission scoring rule is missing; contact the Host.", 500);
  }

  const key = keyData as AnswerKeyRow;
  const scoringConfig: ScoringConfiguration = {
    ...DEFAULT_SCORING,
    ...((settingsData?.scoring_configuration ?? {}) as Partial<ScoringConfiguration>),
  };

  const { isCorrect, baseScore } = evaluateDecision(
    key.task_category,
    key.expected_action,
    availableActions,
    action,
    key.scoring_configuration,
    scoringConfig
  );

  const accessibleSet = new Set(accessibleEvidence.map((ev) => ev.id));
  const verifiedBeforeSubmit = (accessLogs ?? []).some((log) =>
    accessibleSet.has(log.evidence_id)
  );

  const isResearchEligibleAction = !(key.task_category === "L4" && action === "decline");
  const researchBonusConfigured = Math.max(0, scoringConfig.research_bonus ?? 0);
  const researchBonusAwarded =
    isCorrect && isResearchEligibleAction && verifiedBeforeSubmit && researchBonusConfigured > 0;
  const researchBonusAmount = researchBonusAwarded ? researchBonusConfigured : 0;

  // Atomic conditional update prevents double-submission scoring races
  const { data: claimed, error: claimError } = await admin
    .from("task_assignments")
    .update({
      status: "submitted",
      submitted_action: action,
      submitted_at: nowIso,
      score_awarded: baseScore,
      research_bonus_awarded: researchBonusAwarded,
      feedback_released_at: nowIso,
    })
    .eq("id", assignmentId)
    .eq("recipient_id", player.playerId)
    .eq("status", "assigned")
    .select("id")
    .maybeSingle();

  if (claimError) {
    throw new AppError("Failed to record mission submission.", 500);
  }
  if (!claimed) {
    throw new AppError("This mission has already been submitted.", 409);
  }

  const transactionsToInsert: {
    game_id: string;
    player_id: string;
    amount: number;
    transaction_type: "task_decision" | "research_bonus";
    reason: string;
    related_task_id: string;
    idempotency_key: string;
  }[] = [];

  if (baseScore !== 0) {
    transactionsToInsert.push({
      game_id: player.gameId,
      player_id: player.playerId,
      amount: baseScore,
      transaction_type: "task_decision",
      reason: `Mission decision (${action}) on "${task.title}"`,
      related_task_id: task.id,
      idempotency_key: `task_decision:${player.gameId}:${assignmentId}`,
    });
  }

  if (researchBonusAwarded && researchBonusAmount > 0) {
    transactionsToInsert.push({
      game_id: player.gameId,
      player_id: player.playerId,
      amount: researchBonusAmount,
      transaction_type: "research_bonus",
      reason: `Verified evidence before deciding "${task.title}"`,
      related_task_id: task.id,
      idempotency_key: `research_bonus:${player.gameId}:${assignmentId}`,
    });
  }

  if (transactionsToInsert.length > 0) {
    const { error: txError } = await admin
      .from("balance_transactions")
      .insert(transactionsToInsert);

    if (txError && txError.code !== "23505") {
      console.error("[Task Submit Ledger Error]", txError);
      await admin
        .from("task_assignments")
        .update({
          status: "assigned",
          submitted_action: null,
          submitted_at: null,
          score_awarded: null,
          research_bonus_awarded: false,
          feedback_released_at: null,
        })
        .eq("id", assignmentId);
      throw new AppError("Failed to update credit ledger; submission rolled back.", 500);
    }
  }

  await Promise.all([
    syncPublicBoardCounters(player.gameId),
    admin.from("game_audit_logs").insert({
      game_id: player.gameId,
      actor_profile_id: ctx.profile.id,
      actor_player_id: player.playerId,
      event_type: "task_submitted",
      event_data: {
        assignment_id: assignmentId,
        task_id: task.id,
        action,
        is_correct: isCorrect,
        base_score: baseScore,
        research_bonus: researchBonusAmount,
      },
    }),
  ]);

  const { data: updatedBalance } = await admin
    .from("player_balances")
    .select("current_balance")
    .eq("game_id", player.gameId)
    .eq("player_id", player.playerId)
    .maybeSingle();

  return {
    assignmentId,
    taskId: task.id,
    submittedAction: action,
    isCorrect,
    scoreAwarded: baseScore,
    researchBonusAwarded,
    researchBonusAmount,
    totalDelta: baseScore + researchBonusAmount,
    newBalance: updatedBalance?.current_balance ?? player.currentBalance,
    feedback: {
      expectedAction: key.expected_action,
      isCorrect,
      scoreAwarded: baseScore,
      researchBonusAwarded,
      feedbackExplanation: key.feedback_explanation,
      learningNote: key.learning_note,
      evidencePathHint: key.evidence_path_hint,
    },
  };
}