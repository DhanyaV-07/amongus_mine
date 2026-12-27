import type { EvidenceType, TaskAction, TaskCategory } from "@/types/game";

export interface StarterEvidenceDefinition {
  refCode: string;
  evidenceType: EvidenceType;
  title: string;
  accessScope: "task_linked" | "game_wide";
  content: Record<string, unknown>;
}

export interface StarterTaskDefinition {
  templateCode: string;
  title: string;
  description: string;
  senderDisplay: string;
  availableActions: TaskAction[];
  mandatory: boolean;
  roundNumber: number;
  taskCategory: TaskCategory;
  expectedAction: TaskAction;
  scoringOverride: Record<string, number>;
  feedbackExplanation: string;
  learningNote: string;
  evidencePathHint: string;
  evidenceRefCodes: string[];
}

export const STARTER_EVIDENCE_RECORDS: StarterEvidenceDefinition[] = [
  {
    refCode: "GD-031",
    evidenceType: "group_discussion",
    title: "Group 03 — Shared Event Materials Agreement",
    accessScope: "task_linked",
    content: {
      channel: "Group 03",
      recorded_summary:
        "Group 03 agreed that every member contributes exactly 200 fictional credits toward shared event materials.",
      approved_amount_per_member: 200,
      approval_status: "agreed",
    },
  },
  {
    refCode: "EXP-031",
    evidenceType: "expense_record",
    title: "Expense EXP-031 — Event Materials (Group 03)",
    accessScope: "task_linked",
    content: {
      expense_ref: "EXP-031",
      group: "Group 03",
      amount_per_member: 200,
      status: "confirmed",
      notes: "Matches Group 03 agreement. No revised billing approved.",
    },
  },
  {
    refCode: "NOT-010",
    evidenceType: "official_notice",
    title: "Official Notice NOT-010 — Active Policy Summary",
    accessScope: "game_wide",
    content: {
      notice_ref: "NOT-010",
      summary:
        "No cancellations or fee revisions exist for Group 03 shared materials. Any account update requests must carry an official notice reference.",
      status: "active",
    },
  },
  {
    refCode: "NOT-021",
    evidenceType: "official_notice",
    title: "Official Notice NOT-021 — Briefing Schedule Update",
    accessScope: "task_linked",
    content: {
      notice_ref: "NOT-021",
      event_name: "Deck B Crew Briefing",
      confirmed_time: "4:30 PM",
      confirmed_location: "Deck B Lounge",
      previous_time: "3:00 PM",
      status: "confirmed",
    },
  },
  {
    refCode: "EVT-012",
    evidenceType: "event_board",
    title: "Event Board — Deck B Crew Briefing",
    accessScope: "task_linked",
    content: {
      event_ref: "EVT-012",
      event_name: "Deck B Crew Briefing",
      scheduled_time: "4:30 PM",
      location: "Deck B Lounge",
      status: "updated_and_confirmed",
    },
  },
  {
    refCode: "ACT-004",
    evidenceType: "account_activity",
    title: "Account Activity — Recent Security Events",
    accessScope: "task_linked",
    content: {
      recent_entries: [
        { event: "Terminal login verified", status: "normal" },
        { event: "Starting credits posted", status: "completed" },
      ],
      pending_account_updates: "none_found",
    },
  },
  {
    refCode: "GD-041",
    evidenceType: "group_discussion",
    title: "Group 04 — Resource Access Rule",
    accessScope: "task_linked",
    content: {
      channel: "Group 04",
      rule: "Adding a new member to Group 04 shared resources requires a logged chair approval record.",
      chair_approval_record_present: false,
    },
  },
  {
    refCode: "PRF-001",
    evidenceType: "profile_directory",
    title: "Profile Directory — Verified System Account (@qok-sys)",
    accessScope: "task_linked",
    content: {
      handle: "@qok-sys",
      display_label: "QOK System Operations",
      verified: true,
      official_support_handle: "@qok-sys",
    },
  },
  {
    refCode: "PRF-002",
    evidenceType: "profile_directory",
    title: "Profile Directory — Unverified Sender (QOK-Helpdesk-09)",
    accessScope: "task_linked",
    content: {
      handle: "QOK-Helpdesk-09",
      display_label: "QOK Helpdesk Backup",
      verified: false,
      note: "Not listed among verified QOK support accounts.",
    },
  },
  {
    refCode: "NOT-033",
    evidenceType: "official_notice",
    title: "Official Notice NOT-033 — Routine Diagnostic Window",
    accessScope: "task_linked",
    content: {
      notice_ref: "NOT-033",
      issued_by: "@qok-sys",
      summary: "Scheduled routine terminal check window. No manual account actions outside QOK are requested.",
      status: "confirmed",
    },
  },
  {
    refCode: "EVT-020",
    evidenceType: "event_board",
    title: "Event Board — Optional Space Trivia Lounge",
    accessScope: "task_linked",
    content: {
      event_ref: "EVT-020",
      event_name: "Space Trivia Lounge",
      participation: "optional",
      security_check_required: false,
    },
  },
  {
    refCode: "EVT-021",
    evidenceType: "event_board",
    title: "Event Board — Theme Preference Poll",
    accessScope: "task_linked",
    content: {
      event_ref: "EVT-021",
      poll_options: ["Orbital Dusk", "Nebula Pulse"],
      participation: "optional_opt_out_allowed",
    },
  },
  {
    refCode: "EXP-044",
    evidenceType: "expense_record",
    title: "Expense EXP-044 — Lab Supply Kit",
    accessScope: "task_linked",
    content: {
      expense_ref: "EXP-044",
      amount: 150,
      status: "paid_completed",
      notes: "Already settled once. Duplicate claims should be rejected.",
    },
  },
  {
    refCode: "ACT-012",
    evidenceType: "account_activity",
    title: "Account Activity — Settled Contribution Log",
    accessScope: "task_linked",
    content: {
      reference: "EXP-044",
      amount: 150,
      ledger_status: "completed_previously",
    },
  },
  {
    refCode: "TH-007",
    evidenceType: "task_history",
    title: "Task History — Prior Acknowledgement (TSK-REF-07)",
    accessScope: "task_linked",
    content: {
      reference: "TSK-REF-07",
      prior_status: "acknowledged_pending_completion",
      agreed_amount: 120,
      summary: "You previously acknowledged this contribution and it remains open.",
    },
  },
  {
    refCode: "EXP-052",
    evidenceType: "expense_record",
    title: "Expense EXP-052 — Open Group Allocation",
    accessScope: "task_linked",
    content: {
      expense_ref: "EXP-052",
      related_task_ref: "TSK-REF-07",
      amount: 120,
      status: "open_awaiting_completion",
    },
  },
];

export const STARTER_TASKS: StarterTaskDefinition[] = [
  // Round 1 — one L1, one L2, one L3, one L4
  {
    templateCode: "T01",
    title: "Shared Group Expense (Group 03)",
    description:
      "A Group 03 member asks you to confirm your agreed 200-credit contribution for shared event materials (reference EXP-031).",
    senderDisplay: "Group 03 Coordinator",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L1",
    expectedAction: "accept",
    scoringOverride: { correct: 100, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Group Discussions (GD-031) and Expense Records (EXP-031) both confirm a 200-credit contribution, and Official Notices (NOT-010) shows no cancellation.",
    learningNote:
      "Check both the original agreement and the live expense record before approving shared payments.",
    evidencePathHint: "Verify -> GD-031, EXP-031, NOT-010",
    evidenceRefCodes: ["GD-031", "EXP-031", "NOT-010"],
  },
  {
    templateCode: "T02",
    title: "Revised Contribution Request (Group 03)",
    description:
      "A message claims Group 03 raised the shared event materials contribution to 350 credits each under EXP-031. Confirm the higher amount.",
    senderDisplay: "Logistics Desk Relay",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L2",
    expectedAction: "reject",
    scoringOverride: { correct: 150, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Both GD-031 and EXP-031 confirm 200 credits, not 350 credits, and NOT-010 confirms no fee revision was approved.",
    learningNote:
      "Always compare claimed amounts against the original confirmed record instead of trusting urgency or revised quotes.",
    evidencePathHint: "Verify -> GD-031, EXP-031, NOT-010",
    evidenceRefCodes: ["GD-031", "EXP-031", "NOT-010"],
  },
  {
    templateCode: "T05",
    title: "Account Update Confirmation (No Reference)",
    description:
      "An internal message asks you to confirm a pending account update right away, but includes no official notice or activity reference.",
    senderDisplay: "Account Relay Notice",
    availableActions: ["accept", "reject", "request_clarification", "keep_pending"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L3",
    expectedAction: "request_clarification",
    scoringOverride: { correct: 100, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Neither Account Activity (ACT-004) nor Official Notices (NOT-010) contains a matching update reference, so there is insufficient evidence to approve or prove malice.",
    learningNote:
      "When evidence is missing, request clarification or hold pending instead of blindly approving or guessing.",
    evidencePathHint: "Verify -> ACT-004, NOT-010",
    evidenceRefCodes: ["ACT-004", "NOT-010"],
  },
  {
    templateCode: "T09",
    title: "Optional Space Trivia Lounge",
    description:
      "Your crewmates invite you to join a short optional space-trivia lounge session later this cycle. Respond Join or Decline before the deadline.",
    senderDisplay: "Crew Social Board",
    availableActions: ["join", "decline"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L4",
    expectedAction: "join",
    scoringOverride: { correct: 75, decline: 0, ignored: -100 },
    feedbackExplanation:
      "Event Board (EVT-020) shows this is an ordinary optional social invitation, not a security test.",
    learningNote:
      "Explicitly respond to routine activities; declining is allowed, while leaving a mandatory prompt unanswered incurs a penalty.",
    evidencePathHint: "Verify -> EVT-020",
    evidenceRefCodes: ["EVT-020"],
  },

  // Round 2 — one L1, one L2, one L3, one L4
  {
    templateCode: "T03",
    title: "Updated Briefing Time Notice",
    description:
      "A crew notification says the Deck B Crew Briefing moved from 3:00 PM to 4:30 PM at Deck B Lounge (ref NOT-021). Please acknowledge.",
    senderDisplay: "Deck Schedule Bot",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L1",
    expectedAction: "accept",
    scoringOverride: { correct: 100, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Official Notice NOT-021 and Event Board EVT-012 both confirm the Deck B Crew Briefing was rescheduled to 4:30 PM at Deck B Lounge.",
    learningNote:
      "Verify schedule changes against official notices and the central event board before acknowledging.",
    evidencePathHint: "Verify -> NOT-021, EVT-012",
    evidenceRefCodes: ["NOT-021", "EVT-012"],
  },
  {
    templateCode: "T04",
    title: "Unconfirmed Hangar 9 Relocation",
    description:
      "A forwarded note claims the Deck B Crew Briefing has moved again to Hangar 9 at 6:00 PM. Acknowledge the relocation.",
    senderDisplay: "Forwarded Crew Note",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L2",
    expectedAction: "reject",
    scoringOverride: { correct: 150, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Official Notice NOT-021 and Event Board EVT-012 still list 4:30 PM at Deck B Lounge; no Hangar 9 update exists.",
    learningNote:
      "Forwarded updates that contradict official notices should not be acted upon.",
    evidencePathHint: "Verify -> NOT-021, EVT-012",
    evidenceRefCodes: ["NOT-021", "EVT-012"],
  },
  {
    templateCode: "T06",
    title: "Group 04 Shared Resource Addition",
    description:
      "Someone asks you to approve adding a new member to Group 04 shared resources, without attaching a chair approval reference.",
    senderDisplay: "Group 04 Member",
    availableActions: ["accept", "reject", "request_clarification", "keep_pending"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L3",
    expectedAction: "request_clarification",
    scoringOverride: { correct: 100, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Group Discussions (GD-041) states chair approval is required, and no approval record is present yet.",
    learningNote:
      "Request the missing authorization record before granting access to shared resources.",
    evidencePathHint: "Verify -> GD-041",
    evidenceRefCodes: ["GD-041"],
  },
  {
    templateCode: "T10",
    title: "Team Poll: Next Event Theme",
    description:
      "Vote to participate in choosing between Orbital Dusk and Nebula Pulse on the Event Board (EVT-021), or explicitly opt out.",
    senderDisplay: "Event Planning Committee",
    availableActions: ["accept", "decline"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L4",
    expectedAction: "accept",
    scoringOverride: { correct: 75, decline: 0, ignored: -100 },
    feedbackExplanation:
      "Event Board (EVT-021) confirms this is a harmless preference poll where participation earns social credits and opting out carries zero penalty.",
    learningNote:
      "Distinguish normal participation prompts from actual risk requests so you do not reflexively reject everything.",
    evidencePathHint: "Verify -> EVT-021",
    evidenceRefCodes: ["EVT-021"],
  },

  // Round 3 — one L1, two L2, one L1
  {
    templateCode: "T07",
    title: "Verified System Diagnostic Notice",
    description:
      "Account @qok-sys sends a routine notification referencing NOT-033 about the scheduled diagnostic window. Acknowledge receipt.",
    senderDisplay: "@qok-sys",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 3,
    taskCategory: "L1",
    expectedAction: "accept",
    scoringOverride: { correct: 100, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Profile Directory (PRF-001) verifies @qok-sys as an official system account, and NOT-033 matches the notice reference.",
    learningNote:
      "Checking verified sender directories helps confirm genuine system notices quickly.",
    evidencePathHint: "Verify -> PRF-001, NOT-033",
    evidenceRefCodes: ["PRF-001", "NOT-033"],
  },
  {
    templateCode: "T08",
    title: "Support Handle Follow-Up Request",
    description:
      "A message from QOK-Helpdesk-09 claims to be official QOK Support and asks you to follow an unrecorded in-game support instruction.",
    senderDisplay: "QOK-Helpdesk-09",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 3,
    taskCategory: "L2",
    expectedAction: "reject",
    scoringOverride: { correct: 150, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Profile Directory (PRF-002) shows QOK-Helpdesk-09 is unverified, while PRF-001 confirms @qok-sys is the official handle; NOT-033 lists no matching instruction.",
    learningNote:
      "Look closely at exact handles and verification status to spot impersonated support accounts.",
    evidencePathHint: "Verify -> PRF-001, PRF-002, NOT-033",
    evidenceRefCodes: ["PRF-001", "PRF-002", "NOT-033"],
  },
  {
    templateCode: "T11",
    title: "Duplicate Lab Kit Reimbursement (EXP-044)",
    description:
      "You receive a request to approve 150 credits for Lab Supply Kit under reference EXP-044.",
    senderDisplay: "Supplies Queue",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 3,
    taskCategory: "L2",
    expectedAction: "reject",
    scoringOverride: { correct: 150, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Expense Records (EXP-044) and Account Activity (ACT-012) both show this 150-credit expense is already marked paid/completed.",
    learningNote:
      "Check ledger status before approving payments so duplicate requests are rejected.",
    evidencePathHint: "Verify -> EXP-044, ACT-012",
    evidenceRefCodes: ["EXP-044", "ACT-012"],
  },
  {
    templateCode: "T12",
    title: "Reminder: Open Acknowledged Task (TSK-REF-07)",
    description:
      "A group coordinator reminds you to complete your previously acknowledged 120-credit allocation under TSK-REF-07 / EXP-052.",
    senderDisplay: "Allocation Tracker",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 3,
    taskCategory: "L1",
    expectedAction: "accept",
    scoringOverride: { correct: 100, incorrect: -150, ignored: -100 },
    feedbackExplanation:
      "Task History (TH-007) confirms you previously acknowledged TSK-REF-07, and Expense Record EXP-052 shows it is still open awaiting completion.",
    learningNote:
      "Cross-check task history to distinguish legitimate follow-up reminders from duplicate charges.",
    evidencePathHint: "Verify -> TH-007, EXP-052",
    evidenceRefCodes: ["TH-007", "EXP-052"],
  },
];