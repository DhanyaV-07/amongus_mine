export type PlayerRole = "crew_member" | "scammer" | "security_manager";
export type AuthRole = PlayerRole | "host";

export type GameStatus =
  | "lobby"
  | "active"
  | "paused"
  | "final_round"
  | "ended"
  | "ended_early";

export type PlayerStatus = "active" | "restricted" | "neutralised";
export type AccountStatus = "active" | "disabled";

export type TaskCategory = "L1" | "L2" | "L3" | "L4";

export type TaskAction =
  | "accept"
  | "reject"
  | "request_clarification"
  | "keep_pending"
  | "join"
  | "decline";

export type TaskAssignmentStatus =
  | "assigned"
  | "submitted"
  | "ignored"
  | "invalidated";

export type EvidenceType =
  | "group_discussion"
  | "expense_record"
  | "official_notice"
  | "account_activity"
  | "profile_directory"
  | "task_history"
  | "event_board";

export type ReportStatus = "open" | "claimed" | "closed" | "expired";
export type InvestigationStatus = "active" | "completed" | "expired" | "cancelled";
export type InvestigationDecision = "substantiated" | "dismissed" | "unresolved";

export type BribeTier = "low" | "medium" | "high";
export type BribeStatus = "pending" | "accepted" | "rejected" | "expired";

export type MissionStatus = "assigned" | "in_progress" | "completed" | "expired";

export interface ScoringConfiguration {
  l1_correct: number;
  l2_correct: number;
  l3_correct: number;
  l4_join: number;
  l4_decline: number;
  incorrect_decision: number;
  ignored_mandatory: number;
  research_bonus: number;
  report_substantiated: number;
  report_dismissed: number;
  manager_confirm_scammer: number;
  manager_dismiss_false: number;
  manager_wrong_restrict: number;
  manager_wrong_dismiss: number;
  manager_expired_case: number;
  scammer_private_objective: number;
  scammer_trust_task: number;
  scammer_influence_objective: number;
  scammer_round_mission: number;
  scammer_survive_round: number;
  bribe_integrity_multiplier: number;
}

export interface TargetConfiguration {
  crew_member: number;
  scammer: number;
  security_manager: number;
}

export interface BribeTierConfiguration {
  low: number;
  medium: number;
  high: number;
}

export interface TaskDistributionConfiguration {
  crew_member: Record<TaskCategory, number>;
  scammer: Record<TaskCategory, number>;
  security_manager: Record<TaskCategory, number>;
}

export interface PublicBoardState {
  game_id: string;
  game_name: string;
  status: GameStatus;
  current_round: number;
  round_ends_at: string | null;
  final_round_ends_at: string | null;
  remaining_game_seconds: number | null;
  remaining_round_seconds: number | null;
  active_participant_count: number;
  active_scammer_count: number;
  neutralised_count: number;
  aggregate_credit_volume: number;
  updated_at: string;
}

export interface PublicPlayerBalance {
  game_id: string;
  anonymous_player_id: string;
  current_balance: number;
  updated_at: string;
}