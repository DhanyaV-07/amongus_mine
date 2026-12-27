import type {
  BribeTierConfiguration,
  ScoringConfiguration,
  TargetConfiguration,
  TaskDistributionConfiguration,
} from "@/types/game";

export const DEFAULT_GAME_CONFIG = {
  gameName: "SCAMMER AMONG US?!",
  startingBalance: 1000,
  totalDurationSeconds: 60 * 60, // 60 minutes (configurable)
  roundDurationSeconds: 10 * 60, // 10 minutes
  finalRoundDurationSeconds: 5 * 60, // 5 minutes
  investigationDurationSeconds: 120, // 2 minutes
  maxMissionCreditsPerRound: 250,
  conversionTargetRoundingStep: 10,
  allowBribeDebt: false,
} as const;

export const DEFAULT_TARGETS: TargetConfiguration = {
  crew_member: 1600,
  scammer: 1800,
  security_manager: 1600,
};

export const DEFAULT_BRIBE_TIERS: BribeTierConfiguration = {
  low: 100,
  medium: 200,
  high: 300,
};

export const DEFAULT_SCORING: ScoringConfiguration = {
  l1_correct: 100,
  l2_correct: 150,
  l3_correct: 100,
  l4_join: 75,
  l4_decline: 0,
  incorrect_decision: -150,
  ignored_mandatory: -100,
  research_bonus: 25,
  report_substantiated: 100,
  report_dismissed: -100,
  manager_confirm_scammer: 200,
  manager_dismiss_false: 100,
  manager_wrong_restrict: -250,
  manager_wrong_dismiss: -200,
  manager_expired_case: -100,
  scammer_private_objective: 150,
  scammer_trust_task: 75,
  scammer_influence_objective: 75,
  scammer_round_mission: 50,
  scammer_survive_round: 50,
  bribe_integrity_multiplier: 2,
};

// Relative weights used when assigning tasks so roles cannot be guessed from task mix
export const DEFAULT_TASK_DISTRIBUTION: TaskDistributionConfiguration = {
  crew_member: { L1: 40, L2: 20, L3: 20, L4: 20 },
  scammer: { L1: 35, L2: 25, L3: 20, L4: 20 },
  security_manager: { L1: 40, L2: 20, L3: 20, L4: 20 },
};