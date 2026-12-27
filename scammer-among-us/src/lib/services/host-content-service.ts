import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/auth/http";
import { STARTER_EVIDENCE_RECORDS, STARTER_TASKS } from "@/constants/starter-tasks";
import type {
  CreateEvidenceInput,
  CreateTaskInput,
  UpdateEvidenceInput,
  UpdateTaskInput,
} from "@/lib/validations/host-phase3b";
import type { EvidenceType, TaskAction, TaskCategory } from "@/types/game";

export type EvidenceAccessScope = "task_linked" | "investigation_only" | "game_wide";
export type TaskLifecycleStatus = "draft" | "active" | "closed" | "invalidated";

export interface HostEvidenceRecord {
  id: string;
  gameId: string;
  evidenceType: EvidenceType;
  refCode: string;
  title: string;
  content: Record<string, unknown>;
  accessScope: EvidenceAccessScope;
  createdAt: string;
  linkedTaskCount: number;
}

export interface HostTaskRecord {
  id: string;
  gameId: string;
  templateCode: string | null;
  title: string;
  description: string;
  senderId: string | null;
  senderDisplay: string;
  availableActions: TaskAction[];
  mandatory: boolean;
  roundNumber: number;
  status: TaskLifecycleStatus;
  createdAt: string;
  taskCategory: TaskCategory;
  expectedAction: TaskAction;
  scoringConfiguration: Record<string, unknown>;
  feedbackExplanation: string;
  learningNote: string;
  evidencePathHint: string;
  evidenceIds: string[];
  evidenceRefCodes: string[];
  assignmentCount: number;
}

export interface SeedStarterResult {
  createdEvidenceCount: number;
  skippedEvidenceCount: number;
  createdTaskCount: number;
  skippedTaskCount: number;
  evidence: HostEvidenceRecord[];
  tasks: HostTaskRecord[];
}

interface RawAnswerKeyRow {
  task_id: string;
  task_category: TaskCategory;
  expected_action: TaskAction;
  scoring_configuration: Record<string, unknown> | null;
  feedback_explanation: string;
  learning_note: string;
  evidence_path_hint: string;
}

interface RawEvidenceRow {
  id: string;
  game_id: string;
  evidence_type: EvidenceType;
  ref_code: string;
  title: string;
  content: Record<string, unknown> | null;
  access_scope: EvidenceAccessScope;
  created_at: string;
}

interface RawTaskRow {
  id: string;
  game_id: string;
  template_code: string | null;
  title: string;
  description: string;
  sender_id: string | null;
  sender_display: string;
  available_actions: TaskAction[] | null;
  mandatory: boolean;
  round_number: number;
  status: TaskLifecycleStatus;
  created_at: string;
}

async function assertGameExists(gameId: string): Promise<{ id: string; status: string }> {
  const admin = createSupabaseAdminClient();
  const { data: game, error } = await admin
    .from("game_sessions")
    .select("id, status")
    .eq("id", gameId)
    .maybeSingle();

  if (error || !game) {
    throw new AppError("Game not found.", 404);
  }
  return game;
}

async function assertEvidenceBelongsToGame(
  gameId: string,
  evidenceIds: string[]
): Promise<{ id: string; access_scope: EvidenceAccessScope }[]> {
  const uniqueIds = Array.from(new Set(evidenceIds));
  if (uniqueIds.length === 0) return [];

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("evidence_records")
    .select("id, access_scope")
    .eq("game_id", gameId)
    .in("id", uniqueIds);

  if (error) {
    throw new AppError("Failed to validate linked evidence.", 500);
  }

  const rows = (data ?? []) as { id: string; access_scope: EvidenceAccessScope }[];
  if (rows.length !== uniqueIds.length) {
    throw new AppError("One or more linked evidence IDs do not belong to this game.", 400);
  }
  return rows;
}

function enforceFairnessGate(
  status: TaskLifecycleStatus,
  category: TaskCategory,
  linkedEvidence: { id: string; access_scope: EvidenceAccessScope }[]
): void {
  if (status !== "active") return;
  if (category !== "L1" && category !== "L2") return;

  const hasParticipantAccessibleEvidence = linkedEvidence.some(
    (ev) => ev.access_scope === "task_linked" || ev.access_scope === "game_wide"
  );

  if (!hasParticipantAccessibleEvidence) {
    throw new AppError(
      `Fairness Gate: active ${category} tasks must link at least one participant-accessible evidence record (task_linked or game_wide). Save as draft or classify as L3 instead.`,
      400
    );
  }
}

async function assertSenderBelongsToGame(gameId: string, senderId: string | null | undefined) {
  if (!senderId) return;
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("game_players")
    .select("id")
    .eq("game_id", gameId)
    .eq("id", senderId)
    .maybeSingle();

  if (!data) {
    throw new AppError("senderId does not belong to this game.", 400);
  }
}

export async function listGameEvidence(gameId: string): Promise<HostEvidenceRecord[]> {
  await assertGameExists(gameId);
  const admin = createSupabaseAdminClient();

  const { data: evidenceData, error: evError } = await admin
    .from("evidence_records")
    .select("id, game_id, evidence_type, ref_code, title, content, access_scope, created_at")
    .eq("game_id", gameId)
    .order("ref_code", { ascending: true });

  if (evError) {
    throw new AppError("Failed to fetch evidence records.", 500);
  }

  const rows = (evidenceData ?? []) as RawEvidenceRow[];
  const ids = rows.map((r) => r.id);

  const linkCountMap = new Map<string, number>();
  if (ids.length > 0) {
    const { data: links } = await admin
      .from("task_evidence")
      .select("evidence_id")
      .in("evidence_id", ids);

    (links ?? []).forEach((link) => {
      linkCountMap.set(link.evidence_id, (linkCountMap.get(link.evidence_id) ?? 0) + 1);
    });
  }

  return rows.map((row) => ({
    id: row.id,
    gameId: row.game_id,
    evidenceType: row.evidence_type,
    refCode: row.ref_code,
    title: row.title,
    content: row.content ?? {},
    accessScope: row.access_scope,
    createdAt: row.created_at,
    linkedTaskCount: linkCountMap.get(row.id) ?? 0,
  }));
}

export async function createGameEvidence(
  hostProfileId: string,
  gameId: string,
  input: CreateEvidenceInput
): Promise<HostEvidenceRecord> {
  const game = await assertGameExists(gameId);
  if (game.status === "ended" || game.status === "ended_early") {
    throw new AppError("Cannot add evidence after a game has ended.", 409);
  }

  const admin = createSupabaseAdminClient();
  const normalizedRef = input.refCode.toUpperCase();

  const { data, error } = await admin
    .from("evidence_records")
    .insert({
      game_id: gameId,
      evidence_type: input.evidenceType,
      ref_code: normalizedRef,
      title: input.title,
      content: input.content,
      access_scope: input.accessScope,
    })
    .select("id, game_id, evidence_type, ref_code, title, content, access_scope, created_at")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new AppError(
        `Evidence reference code "${normalizedRef}" already exists in this game.`,
        409
      );
    }
    throw new AppError("Failed to create evidence record.", 500);
  }

  const row = data as RawEvidenceRow;

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "evidence_created",
    event_data: {
      evidence_id: row.id,
      ref_code: row.ref_code,
      evidence_type: row.evidence_type,
      access_scope: row.access_scope,
    },
  });

  return {
    id: row.id,
    gameId: row.game_id,
    evidenceType: row.evidence_type,
    refCode: row.ref_code,
    title: row.title,
    content: row.content ?? {},
    accessScope: row.access_scope,
    createdAt: row.created_at,
    linkedTaskCount: 0,
  };
}

async function ensureActiveFairnessIfEvidenceUnavailable(
  gameId: string,
  evidenceId: string,
  actionLabel: "remove" | "restrict"
): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { data: links } = await admin
    .from("task_evidence")
    .select("task_id")
    .eq("evidence_id", evidenceId);

  const taskIds = (links ?? []).map((l) => l.task_id);
  if (taskIds.length === 0) return;

  const [{ data: activeTasks }, { data: answerKeys }, { data: allTaskLinks }] = await Promise.all([
    admin
      .from("tasks")
      .select("id, title")
      .eq("game_id", gameId)
      .eq("status", "active")
      .in("id", taskIds),
    admin
      .from("task_answer_keys")
      .select("task_id, task_category")
      .in("task_id", taskIds),
    admin.from("task_evidence").select("task_id, evidence_id").in("task_id", taskIds),
  ]);

  const categoryByTask = new Map<string, TaskCategory>();
  (answerKeys ?? []).forEach((k) => {
    categoryByTask.set(k.task_id, k.task_category as TaskCategory);
  });

  const criticalTasks = (activeTasks ?? []).filter((t) => {
    const cat = categoryByTask.get(t.id);
    return cat === "L1" || cat === "L2";
  });
  if (criticalTasks.length === 0) return;

  const otherEvidenceIds = Array.from(
    new Set(
      (allTaskLinks ?? [])
        .map((l) => l.evidence_id)
        .filter((id) => id !== evidenceId)
    )
  );

  const accessibleSet = new Set<string>();
  if (otherEvidenceIds.length > 0) {
    const { data: otherEvidence } = await admin
      .from("evidence_records")
      .select("id, access_scope")
      .eq("game_id", gameId)
      .in("id", otherEvidenceIds);

    (otherEvidence ?? []).forEach((ev) => {
      if (ev.access_scope === "task_linked" || ev.access_scope === "game_wide") {
        accessibleSet.add(ev.id);
      }
    });
  }

  for (const task of criticalTasks) {
    const hasBackup = (allTaskLinks ?? []).some(
      (l) => l.task_id === task.id && l.evidence_id !== evidenceId && accessibleSet.has(l.evidence_id)
    );
    if (!hasBackup) {
      throw new AppError(
        `Fairness Gate: cannot ${actionLabel} this evidence because active ${categoryByTask.get(task.id)} task "${task.title}" depends on it as its only accessible source.`,
        409
      );
    }
  }
}

export async function updateGameEvidence(
  hostProfileId: string,
  gameId: string,
  evidenceId: string,
  input: UpdateEvidenceInput
): Promise<HostEvidenceRecord> {
  const game = await assertGameExists(gameId);
  if (game.status === "ended" || game.status === "ended_early") {
    throw new AppError("Cannot modify evidence after a game has ended.", 409);
  }

  const admin = createSupabaseAdminClient();
  const { data: existing, error: fetchError } = await admin
    .from("evidence_records")
    .select("id, game_id, evidence_type, ref_code, title, content, access_scope, created_at")
    .eq("id", evidenceId)
    .eq("game_id", gameId)
    .maybeSingle();

  if (fetchError || !existing) {
    throw new AppError("Evidence record not found.", 404);
  }

  if (input.accessScope === "investigation_only" && existing.access_scope !== "investigation_only") {
    await ensureActiveFairnessIfEvidenceUnavailable(gameId, evidenceId, "restrict");
  }

  const patch: Record<string, unknown> = {};
  if (input.evidenceType !== undefined) patch.evidence_type = input.evidenceType;
  if (input.refCode !== undefined) patch.ref_code = input.refCode.toUpperCase();
  if (input.title !== undefined) patch.title = input.title;
  if (input.content !== undefined) patch.content = input.content;
  if (input.accessScope !== undefined) patch.access_scope = input.accessScope;

  const { data: updated, error: updateError } = await admin
    .from("evidence_records")
    .update(patch)
    .eq("id", evidenceId)
    .eq("game_id", gameId)
    .select("id, game_id, evidence_type, ref_code, title, content, access_scope, created_at")
    .single();

  if (updateError) {
    if (updateError.code === "23505") {
      throw new AppError("Another evidence record already uses that reference code.", 409);
    }
    throw new AppError("Failed to update evidence record.", 500);
  }

  const row = updated as RawEvidenceRow;

  const { count: linkedCount } = await admin
    .from("task_evidence")
    .select("id", { count: "exact", head: true })
    .eq("evidence_id", evidenceId);

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "evidence_updated",
    event_data: {
      evidence_id: row.id,
      updated_fields: Object.keys(input),
    },
  });

  return {
    id: row.id,
    gameId: row.game_id,
    evidenceType: row.evidence_type,
    refCode: row.ref_code,
    title: row.title,
    content: row.content ?? {},
    accessScope: row.access_scope,
    createdAt: row.created_at,
    linkedTaskCount: linkedCount ?? 0,
  };
}

export async function deleteGameEvidence(
  hostProfileId: string,
  gameId: string,
  evidenceId: string
): Promise<void> {
  await assertGameExists(gameId);
  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin
    .from("evidence_records")
    .select("id, ref_code")
    .eq("id", evidenceId)
    .eq("game_id", gameId)
    .maybeSingle();

  if (!existing) {
    throw new AppError("Evidence record not found.", 404);
  }

  const { count: accessLogCount } = await admin
    .from("evidence_access_logs")
    .select("id", { count: "exact", head: true })
    .eq("evidence_id", evidenceId);

  if ((accessLogCount ?? 0) > 0) {
    throw new AppError(
      "Cannot delete evidence that players have already accessed; it must stay in the audit trail.",
      409
    );
  }

  await ensureActiveFairnessIfEvidenceUnavailable(gameId, evidenceId, "remove");

  const { error: deleteError } = await admin
    .from("evidence_records")
    .delete()
    .eq("id", evidenceId)
    .eq("game_id", gameId);

  if (deleteError) {
    throw new AppError("Failed to delete evidence record.", 500);
  }

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "evidence_deleted",
    event_data: { evidence_id: evidenceId, ref_code: existing.ref_code },
  });
}

async function hydrateTasks(gameId: string, taskRows: RawTaskRow[]): Promise<HostTaskRecord[]> {
  if (taskRows.length === 0) return [];
  const admin = createSupabaseAdminClient();
  const taskIds = taskRows.map((t) => t.id);

  const [{ data: keyRows }, { data: linkRows }, { data: assignmentRows }] = await Promise.all([
    admin
      .from("task_answer_keys")
      .select(
        "task_id, task_category, expected_action, scoring_configuration, feedback_explanation, learning_note, evidence_path_hint"
      )
      .in("task_id", taskIds),
    admin.from("task_evidence").select("task_id, evidence_id").in("task_id", taskIds),
    admin.from("task_assignments").select("task_id").in("task_id", taskIds),
  ]);

  const keyByTask = new Map<string, RawAnswerKeyRow>();
  ((keyRows ?? []) as RawAnswerKeyRow[]).forEach((k) => keyByTask.set(k.task_id, k));

  const evidenceIdsByTask = new Map<string, string[]>();
  const allEvIds = new Set<string>();
  (linkRows ?? []).forEach((l) => {
    const arr = evidenceIdsByTask.get(l.task_id) ?? [];
    arr.push(l.evidence_id);
    evidenceIdsByTask.set(l.task_id, arr);
    allEvIds.add(l.evidence_id);
  });

  const refCodeByEvId = new Map<string, string>();
  if (allEvIds.size > 0) {
    const { data: evRows } = await admin
      .from("evidence_records")
      .select("id, ref_code")
      .eq("game_id", gameId)
      .in("id", Array.from(allEvIds));

    (evRows ?? []).forEach((ev) => refCodeByEvId.set(ev.id, ev.ref_code));
  }

  const assignmentCountByTask = new Map<string, number>();
  (assignmentRows ?? []).forEach((a) => {
    assignmentCountByTask.set(a.task_id, (assignmentCountByTask.get(a.task_id) ?? 0) + 1);
  });

  return taskRows.map((task) => {
    const key = keyByTask.get(task.id);
    const evIds = evidenceIdsByTask.get(task.id) ?? [];
    return {
      id: task.id,
      gameId: task.game_id,
      templateCode: task.template_code,
      title: task.title,
      description: task.description,
      senderId: task.sender_id,
      senderDisplay: task.sender_display,
      availableActions: task.available_actions ?? [],
      mandatory: task.mandatory,
      roundNumber: task.round_number,
      status: task.status,
      createdAt: task.created_at,
      taskCategory: key?.task_category ?? "L3",
      expectedAction: key?.expected_action ?? "request_clarification",
      scoringConfiguration: key?.scoring_configuration ?? {},
      feedbackExplanation: key?.feedback_explanation ?? "",
      learningNote: key?.learning_note ?? "",
      evidencePathHint: key?.evidence_path_hint ?? "",
      evidenceIds: evIds,
      evidenceRefCodes: evIds
        .map((id) => refCodeByEvId.get(id))
        .filter((code): code is string => Boolean(code)),
      assignmentCount: assignmentCountByTask.get(task.id) ?? 0,
    };
  });
}

export async function listGameTasks(gameId: string): Promise<HostTaskRecord[]> {
  await assertGameExists(gameId);
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("tasks")
    .select(
      "id, game_id, template_code, title, description, sender_id, sender_display, available_actions, mandatory, round_number, status, created_at"
    )
    .eq("game_id", gameId)
    .order("round_number", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    throw new AppError("Failed to fetch task pool.", 500);
  }

  return hydrateTasks(gameId, (data ?? []) as RawTaskRow[]);
}

export async function getGameTask(gameId: string, taskId: string): Promise<HostTaskRecord> {
  await assertGameExists(gameId);
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("tasks")
    .select(
      "id, game_id, template_code, title, description, sender_id, sender_display, available_actions, mandatory, round_number, status, created_at"
    )
    .eq("id", taskId)
    .eq("game_id", gameId)
    .maybeSingle();

  if (error || !data) {
    throw new AppError("Task not found.", 404);
  }

  const hydrated = await hydrateTasks(gameId, [data as RawTaskRow]);
  return hydrated[0];
}

export async function createGameTask(
  hostProfileId: string,
  gameId: string,
  input: CreateTaskInput
): Promise<HostTaskRecord> {
  const game = await assertGameExists(gameId);
  if (game.status === "ended" || game.status === "ended_early") {
    throw new AppError("Cannot add tasks after a game has ended.", 409);
  }

  await assertSenderBelongsToGame(gameId, input.senderId);
  const validEvidence = await assertEvidenceBelongsToGame(gameId, input.evidenceIds);
  enforceFairnessGate(input.status, input.taskCategory, validEvidence);

  const admin = createSupabaseAdminClient();
  const { data: createdTask, error: taskError } = await admin
    .from("tasks")
    .insert({
      game_id: gameId,
      template_code: input.templateCode ? input.templateCode.toUpperCase() : null,
      title: input.title,
      description: input.description,
      sender_id: input.senderId ?? null,
      sender_display: input.senderDisplay,
      available_actions: input.availableActions,
      mandatory: input.mandatory,
      round_number: input.roundNumber,
      status: input.status,
    })
    .select("id")
    .single();

  if (taskError || !createdTask) {
    throw new AppError("Failed to create task.", 500);
  }

  const { error: keyError } = await admin.from("task_answer_keys").insert({
    task_id: createdTask.id,
    task_category: input.taskCategory,
    expected_action: input.expectedAction,
    scoring_configuration: input.scoringOverride ?? {},
    feedback_explanation: input.feedbackExplanation,
    learning_note: input.learningNote,
    evidence_path_hint: input.evidencePathHint,
  });

  if (keyError) {
    await admin.from("tasks").delete().eq("id", createdTask.id);
    throw new AppError("Failed to save task answer key; task rolled back.", 500);
  }

  if (validEvidence.length > 0) {
    const { error: linkError } = await admin.from("task_evidence").insert(
      validEvidence.map((ev) => ({
        task_id: createdTask.id,
        evidence_id: ev.id,
      }))
    );

    if (linkError) {
      await admin.from("tasks").delete().eq("id", createdTask.id);
      throw new AppError("Failed to link task evidence; task rolled back.", 500);
    }
  }

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "task_created",
    event_data: {
      task_id: createdTask.id,
      template_code: input.templateCode ?? null,
      task_category: input.taskCategory,
      round_number: input.roundNumber,
      status: input.status,
      linked_evidence_count: validEvidence.length,
    },
  });

  return getGameTask(gameId, createdTask.id);
}

export async function updateGameTask(
  hostProfileId: string,
  gameId: string,
  taskId: string,
  input: UpdateTaskInput
): Promise<HostTaskRecord> {
  const game = await assertGameExists(gameId);
  if (game.status === "ended" || game.status === "ended_early") {
    throw new AppError("Cannot modify tasks after a game has ended.", 409);
  }

  const existing = await getGameTask(gameId, taskId);
  await assertSenderBelongsToGame(gameId, input.senderId);

  const nextStatus = input.status ?? existing.status;
  const nextCategory = input.taskCategory ?? existing.taskCategory;
  const nextActions = input.availableActions ?? existing.availableActions;
  const nextExpected = input.expectedAction ?? existing.expectedAction;

  if (!nextActions.includes(nextExpected)) {
    throw new AppError("expectedAction must be one of availableActions.", 400);
  }

  const nextEvidenceIds = input.evidenceIds ?? existing.evidenceIds;
  const validatedEvidence = await assertEvidenceBelongsToGame(gameId, nextEvidenceIds);
  enforceFairnessGate(nextStatus, nextCategory, validatedEvidence);

  const admin = createSupabaseAdminClient();
  const taskPatch: Record<string, unknown> = {};
  if (input.templateCode !== undefined) {
    taskPatch.template_code = input.templateCode ? input.templateCode.toUpperCase() : null;
  }
  if (input.title !== undefined) taskPatch.title = input.title;
  if (input.description !== undefined) taskPatch.description = input.description;
  if (input.senderId !== undefined) taskPatch.sender_id = input.senderId;
  if (input.senderDisplay !== undefined) taskPatch.sender_display = input.senderDisplay;
  if (input.availableActions !== undefined) taskPatch.available_actions = input.availableActions;
  if (input.mandatory !== undefined) taskPatch.mandatory = input.mandatory;
  if (input.roundNumber !== undefined) taskPatch.round_number = input.roundNumber;
  if (input.status !== undefined) taskPatch.status = input.status;

  if (Object.keys(taskPatch).length > 0) {
    const { error: taskUpdateError } = await admin
      .from("tasks")
      .update(taskPatch)
      .eq("id", taskId)
      .eq("game_id", gameId);

    if (taskUpdateError) {
      throw new AppError("Failed to update task.", 500);
    }
  }

  const keyChanged =
    input.taskCategory !== undefined ||
    input.expectedAction !== undefined ||
    input.scoringOverride !== undefined ||
    input.feedbackExplanation !== undefined ||
    input.learningNote !== undefined ||
    input.evidencePathHint !== undefined;

  if (keyChanged) {
    const { error: keyError } = await admin.from("task_answer_keys").upsert(
      {
        task_id: taskId,
        task_category: nextCategory,
        expected_action: nextExpected,
        scoring_configuration: input.scoringOverride ?? existing.scoringConfiguration,
        feedback_explanation: input.feedbackExplanation ?? existing.feedbackExplanation,
        learning_note: input.learningNote ?? existing.learningNote,
        evidence_path_hint: input.evidencePathHint ?? existing.evidencePathHint,
      },
      { onConflict: "task_id" }
    );

    if (keyError) {
      throw new AppError("Failed to update task answer key.", 500);
    }
  }

  if (input.evidenceIds !== undefined) {
    const desiredIds = new Set(validatedEvidence.map((e) => e.id));
    const currentIds = new Set(existing.evidenceIds);

    const toAdd = Array.from(desiredIds).filter((id) => !currentIds.has(id));
    const toRemove = Array.from(currentIds).filter((id) => !desiredIds.has(id));

    if (toAdd.length > 0) {
      const { error: addError } = await admin.from("task_evidence").insert(
        toAdd.map((evidenceId) => ({
          task_id: taskId,
          evidence_id: evidenceId,
        }))
      );
      if (addError) {
        throw new AppError("Failed to add task evidence links.", 500);
      }
    }

    if (toRemove.length > 0) {
      const { error: removeError } = await admin
        .from("task_evidence")
        .delete()
        .eq("task_id", taskId)
        .in("evidence_id", toRemove);
      if (removeError) {
        throw new AppError("Failed to remove old task evidence links.", 500);
      }
    }
  }

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "task_updated",
    event_data: {
      task_id: taskId,
      updated_fields: Object.keys(input),
    },
  });

  return getGameTask(gameId, taskId);
}

export async function deleteGameTask(
  hostProfileId: string,
  gameId: string,
  taskId: string
): Promise<void> {
  await assertGameExists(gameId);
  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin
    .from("tasks")
    .select("id, title")
    .eq("id", taskId)
    .eq("game_id", gameId)
    .maybeSingle();

  if (!existing) {
    throw new AppError("Task not found.", 404);
  }

  const { count: assignmentCount } = await admin
    .from("task_assignments")
    .select("id", { count: "exact", head: true })
    .eq("task_id", taskId);

  if ((assignmentCount ?? 0) > 0) {
    throw new AppError(
      "Cannot delete a task that has already been assigned to players. Set status to 'invalidated' instead.",
      409
    );
  }

  const { error: deleteError } = await admin
    .from("tasks")
    .delete()
    .eq("id", taskId)
    .eq("game_id", gameId);

  if (deleteError) {
    throw new AppError("Failed to delete task.", 500);
  }

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "task_deleted",
    event_data: { task_id: taskId, title: existing.title },
  });
}

export async function seedStarterTaskBank(
  hostProfileId: string,
  gameId: string
): Promise<SeedStarterResult> {
  const game = await assertGameExists(gameId);
  if (game.status === "ended" || game.status === "ended_early") {
    throw new AppError("Cannot seed tasks after a game has ended.", 409);
  }

  const admin = createSupabaseAdminClient();

  const [{ data: existingEvidence }, { data: existingTasks }] = await Promise.all([
    admin.from("evidence_records").select("id, ref_code").eq("game_id", gameId),
    admin.from("tasks").select("id, template_code").eq("game_id", gameId),
  ]);

  const evidenceIdByRef = new Map<string, string>();
  (existingEvidence ?? []).forEach((ev) => {
    evidenceIdByRef.set(ev.ref_code.toUpperCase(), ev.id);
  });

  let createdEvidenceCount = 0;
  let skippedEvidenceCount = 0;

  for (const starterEv of STARTER_EVIDENCE_RECORDS) {
    const normalizedRef = starterEv.refCode.toUpperCase();
    if (evidenceIdByRef.has(normalizedRef)) {
      skippedEvidenceCount += 1;
      continue;
    }

    const { data: insertedEv, error: evError } = await admin
      .from("evidence_records")
      .insert({
        game_id: gameId,
        evidence_type: starterEv.evidenceType,
        ref_code: normalizedRef,
        title: starterEv.title,
        content: starterEv.content,
        access_scope: starterEv.accessScope,
      })
      .select("id")
      .single();

    if (evError || !insertedEv) {
      throw new AppError(`Failed to seed evidence record ${normalizedRef}.`, 500);
    }

    evidenceIdByRef.set(normalizedRef, insertedEv.id);
    createdEvidenceCount += 1;
  }

  const existingTemplateSet = new Set<string>(
    (existingTasks ?? [])
      .map((t) => (t.template_code ? t.template_code.toUpperCase() : ""))
      .filter((code) => code.length > 0)
  );

  let createdTaskCount = 0;
  let skippedTaskCount = 0;

  for (const starterTask of STARTER_TASKS) {
    const normalizedCode = starterTask.templateCode.toUpperCase();
    if (existingTemplateSet.has(normalizedCode)) {
      skippedTaskCount += 1;
      continue;
    }

    const linkedEvidenceIds = starterTask.evidenceRefCodes
      .map((ref) => evidenceIdByRef.get(ref.toUpperCase()))
      .filter((id): id is string => Boolean(id));

    if (
      (starterTask.taskCategory === "L1" || starterTask.taskCategory === "L2") &&
      linkedEvidenceIds.length === 0
    ) {
      throw new AppError(`Starter task ${normalizedCode} is missing required evidence links.`, 500);
    }

    const { data: insertedTask, error: taskError } = await admin
      .from("tasks")
      .insert({
        game_id: gameId,
        template_code: normalizedCode,
        title: starterTask.title,
        description: starterTask.description,
        sender_id: null,
        sender_display: starterTask.senderDisplay,
        available_actions: starterTask.availableActions,
        mandatory: starterTask.mandatory,
        round_number: starterTask.roundNumber,
        status: "active",
      })
      .select("id")
      .single();

    if (taskError || !insertedTask) {
      throw new AppError(`Failed to seed starter task ${normalizedCode}.`, 500);
    }

    const { error: keyError } = await admin.from("task_answer_keys").insert({
      task_id: insertedTask.id,
      task_category: starterTask.taskCategory,
      expected_action: starterTask.expectedAction,
      scoring_configuration: starterTask.scoringOverride,
      feedback_explanation: starterTask.feedbackExplanation,
      learning_note: starterTask.learningNote,
      evidence_path_hint: starterTask.evidencePathHint,
    });

    if (keyError) {
      await admin.from("tasks").delete().eq("id", insertedTask.id);
      throw new AppError(`Failed to seed answer key for ${normalizedCode}.`, 500);
    }

    if (linkedEvidenceIds.length > 0) {
      const { error: linkError } = await admin.from("task_evidence").insert(
        linkedEvidenceIds.map((evidenceId) => ({
          task_id: insertedTask.id,
          evidence_id: evidenceId,
        }))
      );
      if (linkError) {
        await admin.from("tasks").delete().eq("id", insertedTask.id);
        throw new AppError(`Failed to link evidence for ${normalizedCode}.`, 500);
      }
    }

    existingTemplateSet.add(normalizedCode);
    createdTaskCount += 1;
  }

  await admin.from("game_audit_logs").insert({
    game_id: gameId,
    actor_profile_id: hostProfileId,
    event_type: "starter_bank_seeded",
    event_data: {
      created_evidence: createdEvidenceCount,
      skipped_evidence: skippedEvidenceCount,
      created_tasks: createdTaskCount,
      skipped_tasks: skippedTaskCount,
    },
  });

  const [evidence, tasks] = await Promise.all([
    listGameEvidence(gameId),
    listGameTasks(gameId),
  ]);

  return {
    createdEvidenceCount,
    skippedEvidenceCount,
    createdTaskCount,
    skippedTaskCount,
    evidence,
    tasks,
  };
}