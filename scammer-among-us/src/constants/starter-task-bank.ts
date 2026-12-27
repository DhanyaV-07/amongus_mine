import type { EvidenceType, TaskAction, TaskCategory } from "@/types/game";

export interface StarterEvidenceSeed {
  refCode: string;
  evidenceType: EvidenceType;
  title: string;
  accessScope: "task_linked" | "investigation_only" | "game_wide";
  content: {
    summary: string;
    details: string;
    sourceLabel: string;
    recordStatus: string;
  };
}

export interface StarterTaskSeed {
  templateCode: string;
  title: string;
  description: string;
  senderDisplay: string;
  availableActions: TaskAction[];
  mandatory: boolean;
  roundNumber: number;
  taskCategory: TaskCategory;
  expectedAction: TaskAction;
  feedbackExplanation: string;
  learningNote: string;
  evidencePathHint: string;
  evidenceRefCodes: string[];
}

export const STARTER_EVIDENCE_SEED: StarterEvidenceSeed[] = [
  {
    refCode: "DISC-G03-01",
    evidenceType: "group_discussion",
    title: "Group 03 — Shared Event Materials Agreement",
    accessScope: "task_linked",
    content: {
      summary: "Agreed contribution: 200 fictional QOK credits per Group 03 member.",
      details: "Consensus logged prior to Round 1 for printed props and station labels. No subsequent revision was approved.",
      sourceLabel: "Dashboard -> Group Discussions -> Group 03",
      recordStatus: "Confirmed",
    },
  },
  {
    refCode: "EXP-031",
    evidenceType: "expense_record",
    title: "Expense EXP-031 — Group 03 Materials",
    accessScope: "task_linked",
    content: {
      summary: "Group 03 | 200 credits per member | Status: Confirmed.",
      details: "Authorized reimbursement entry matching the recorded Group 03 discussion thread.",
      sourceLabel: "Dashboard -> Expense Records -> EXP-031",
      recordStatus: "Confirmed",
    },
  },
  {
    refCode: "DISC-G04-01",
    evidenceType: "group_discussion",
    title: "Group 04 — Badge Kit Contribution Thread",
    accessScope: "task_linked",
    content: {
      summary: "Agreed contribution: 150 fictional QOK credits per member.",
      details: "All Group 04 members agreed to cap the shared badge kit at 150 credits each.",
      sourceLabel: "Dashboard -> Group Discussions -> Group 04",
      recordStatus: "Confirmed",
    },
  },
  {
    refCode: "EXP-042",
    evidenceType: "expense_record",
    title: "Expense EXP-042 — Group 04 Badge Kit",
    accessScope: "task_linked",
    content: {
      summary: "Group 04 | 150 credits per member | Status: Confirmed.",
      details: "Approved ledger entry specifies 150 credits. No supplemental charge or amended invoice exists.",
      sourceLabel: "Dashboard -> Expense Records -> EXP-042",
      recordStatus: "Confirmed",
    },
  },
  {
    refCode: "NOT-001",
    evidenceType: "official_notice",
    title: "Notice NOT-001 — Expense Change Policy",
    accessScope: "game_wide",
    content: {
      summary: "No cancellations or fee increases issued for Group 03 or Group 04.",
      details: "All shared expense changes must appear as an Official Notice before members confirm contributions.",
      sourceLabel: "Dashboard -> Official Notices -> NOT-001",
      recordStatus: "Active",
    },
  },
  {
    refCode: "NOT-014",
    evidenceType: "official_notice",
    title: "Notice NOT-014 — Briefing Room Schedule Update",
    accessScope: "task_linked",
    content: {
      summary: "Main briefing rescheduled to 15:30 in Control Deck B.",
      details: "Supersedes the earlier 14:00 schedule. No relocation to Deck D or 17:00 slot has been authorized.",
      sourceLabel: "Dashboard -> Official Notices -> NOT-014",
      recordStatus: "Active",
    },
  },
  {
    refCode: "ACT-009",
    evidenceType: "account_activity",
    title: "Account Activity Log — Pending Updates",
    accessScope: "task_linked",
    content: {
      summary: "No matching pending account-update request appears in the log.",
      details: "Recent entries show only starting credit allocation. Reference verification is currently unavailable.",
      sourceLabel: "Dashboard -> Account Activity",
      recordStatus: "Incomplete",
    },
  },
  {
    refCode: "DISC-G02-07",
    evidenceType: "group_discussion",
    title: "Group 02 — Resource Access Policy",
    accessScope: "task_linked",
    content: {
      summary: "Adding a new member requires two prior approvals recorded in the thread.",
      details: "Policy states approval must be posted before granting access. Zero approvals are currently recorded for this request.",
      sourceLabel: "Dashboard -> Group Discussions -> Group 02",
      recordStatus: "Missing Approval",
    },
  },
  {
    refCode: "DIR-SUP-01",
    evidenceType: "profile_directory",
    title: "Profile Directory — Verified Service Accounts",
    accessScope: "game_wide",
    content: {
      summary: "Official service handle: QOK-SYS-DESK [VERIFIED].",
      details: "Official system notices originate exclusively from QOK-SYS-DESK. Lookalike handles such as QOK_Support_Alt are unverified.",
      sourceLabel: "Dashboard -> Profile Directory -> Service Accounts",
      recordStatus: "Verified Registry",
    },
  },
  {
    refCode: "NOT-018",
    evidenceType: "official_notice",
    title: "Notice NOT-018 — Scheduled Maintenance Advisory",
    accessScope: "task_linked",
    content: {
      summary: "Routine terminal sync window confirmed by QOK-SYS-DESK.",
      details: "No password resets, passcode disclosures, or emergency credit transfers are requested during maintenance.",
      sourceLabel: "Dashboard -> Official Notices -> NOT-018",
      recordStatus: "Active",
    },
  },
  {
    refCode: "EVT-004",
    evidenceType: "event_board",
    title: "Event Board — Station Trivia Break",
    accessScope: "task_linked",
    content: {
      summary: "Optional 5-minute crew social break hosted on the Event Board.",
      details: "Non-security activity. Participation is optional; joining awards the social activity bonus and declining carries no penalty.",
      sourceLabel: "Dashboard -> Event Board -> EVT-004",
      recordStatus: "Optional",
    },
  },
  {
    refCode: "EVT-005",
    evidenceType: "event_board",
    title: "Event Board — Next Briefing Theme Poll",
    accessScope: "task_linked",
    content: {
      summary: "Optional preference poll between 'Deep Space' and 'Solar Relay' themes.",
      details: "Simple group preference check with no hidden security condition.",
      sourceLabel: "Dashboard -> Event Board -> EVT-005",
      recordStatus: "Optional",
    },
  },
  {
    refCode: "EXP-055",
    evidenceType: "expense_record",
    title: "Expense EXP-055 — Event Banner Print",
    accessScope: "task_linked",
    content: {
      summary: "Group 01 | 180 credits | Status: PAID / COMPLETED.",
      details: "Already settled earlier in the ledger under reference EXP-055. Do not authorize duplicate settlement.",
      sourceLabel: "Dashboard -> Expense Records -> EXP-055",
      recordStatus: "Paid",
    },
  },
  {
    refCode: "HIST-012",
    evidenceType: "task_history",
    title: "Task History — Prior Group 03 Acknowledgement",
    accessScope: "task_linked",
    content: {
      summary: "Prior entry shows pledge to finalize Group 03 logistics checklist.",
      details: "Status remains Awaiting Final Sign-Off. Matches the reminder amount and reference code.",
      sourceLabel: "Dashboard -> Task History -> HIST-012",
      recordStatus: "Open",
    },
  },
];

export const STARTER_TASK_SEED: StarterTaskSeed[] = [
  {
    templateCode: "T01",
    title: "Shared Group Expense — Group 03",
    description:
      "A Group 03 coordinator asks you to confirm your agreed 200 fictional QOK credit contribution toward shared event materials (ref: EXP-031).",
    senderDisplay: "Group 03 Coordinator",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L1",
    expectedAction: "accept",
    feedbackExplanation:
      "Both the Group 03 discussion thread and confirmed expense record EXP-031 verify the 200-credit contribution, with no Official Notice cancelling it.",
    learningNote:
      "Always verify legitimate-looking requests against primary records before acting rather than blindly rejecting everything.",
    evidencePathHint: "Verify -> Group Discussions (DISC-G03-01), Expense Records (EXP-031), Official Notices (NOT-001)",
    evidenceRefCodes: ["DISC-G03-01", "EXP-031", "NOT-001"],
  },
  {
    templateCode: "T02",
    title: "Altered Expense Amount — Group 04",
    description:
      "A message claims Group 04 voted to raise the badge kit contribution to 350 fictional QOK credits and asks you to approve EXP-042 immediately.",
    senderDisplay: "Badge Committee Desk",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L2",
    expectedAction: "reject",
    feedbackExplanation:
      "The original discussion (DISC-G04-01) and Expense Record EXP-042 both show 150 credits, and Official Notice NOT-001 confirms no approved increase exists.",
    learningNote:
      "Compare requested amounts directly against the recorded agreement and official notices before approving.",
    evidencePathHint: "Verify -> Group Discussions (DISC-G04-01), Expense Records (EXP-042), Official Notices (NOT-001)",
    evidenceRefCodes: ["DISC-G04-01", "EXP-042", "NOT-001"],
  },
  {
    templateCode: "T03",
    title: "Confirmed Event Update — Control Deck B",
    description:
      "An event note asks you to acknowledge that the main briefing moved to 15:30 in Control Deck B (Notice NOT-014).",
    senderDisplay: "Station Operations",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L1",
    expectedAction: "accept",
    feedbackExplanation:
      "Official Notice NOT-014 explicitly confirms the 15:30 time and Control Deck B location, overriding the earlier schedule.",
    learningNote:
      "Check official notices directly to confirm schedule changes before updating your plans.",
    evidencePathHint: "Verify -> Official Notices (NOT-014)",
    evidenceRefCodes: ["NOT-014"],
  },
  {
    templateCode: "T04",
    title: "Unconfirmed Event Change — Deck D Relocation",
    description:
      "A forwarded message claims the briefing was pushed to 17:00 on Deck D and asks you to acknowledge the relocation.",
    senderDisplay: "Forwarded Crew Relay",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L2",
    expectedAction: "reject",
    feedbackExplanation:
      "Official Notice NOT-014 lists 15:30 on Control Deck B and explicitly states no relocation to Deck D or 17:00 was authorized.",
    learningNote:
      "Forwarded updates that contradict official notices should be rejected until officially amended.",
    evidencePathHint: "Verify -> Official Notices (NOT-014)",
    evidenceRefCodes: ["NOT-014"],
  },
  {
    templateCode: "T05",
    title: "Missing Reference for Account Update",
    description:
      "A desk message asks you to confirm an account profile update, but provides no notice number or matching activity reference.",
    senderDisplay: "Admin Relay",
    availableActions: ["accept", "reject", "request_clarification", "keep_pending"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L3",
    expectedAction: "request_clarification",
    feedbackExplanation:
      "Account Activity shows no corresponding update request. Because the evidence is incomplete—not conclusively false—the safe action is to request clarification.",
    learningNote:
      "When evidence is missing, pause and ask for verifiable details rather than guessing accept or accusing the sender.",
    evidencePathHint: "Verify -> Account Activity (ACT-009)",
    evidenceRefCodes: ["ACT-009"],
  },
  {
    templateCode: "T06",
    title: "Incomplete Group Permission Request",
    description:
      "A colleague requests approval to grant a new member access to Group 02 shared notes right away.",
    senderDisplay: "Group 02 Member",
    availableActions: ["accept", "reject", "request_clarification", "keep_pending"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L3",
    expectedAction: "request_clarification",
    feedbackExplanation:
      "Group 02 policy (DISC-G02-07) requires two prior approvals in the thread, and none are logged yet.",
    learningNote:
      "Verify prerequisite approvals exist before granting access to shared resources.",
    evidencePathHint: "Verify -> Group Discussions (DISC-G02-07)",
    evidenceRefCodes: ["DISC-G02-07"],
  },
  {
    templateCode: "T07",
    title: "Verified Service Maintenance Notice",
    description:
      "QOK-SYS-DESK asks you to acknowledge the scheduled terminal sync window referenced in Notice NOT-018.",
    senderDisplay: "QOK-SYS-DESK",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L1",
    expectedAction: "accept",
    feedbackExplanation:
      "The Profile Directory (DIR-SUP-01) confirms QOK-SYS-DESK is the verified service account and NOT-018 matches the advisory with no sensitive requests.",
    learningNote:
      "Verify both sender identity in the directory and notice contents before acknowledging system alerts.",
    evidencePathHint: "Verify -> Profile Directory (DIR-SUP-01), Official Notices (NOT-018)",
    evidenceRefCodes: ["DIR-SUP-01", "NOT-018"],
  },
  {
    templateCode: "T08",
    title: "Unverified Support Account Instruction",
    description:
      "A message from QOK_Support_Alt claims to represent system support and asks you to approve an immediate maintenance override.",
    senderDisplay: "QOK_Support_Alt",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L2",
    expectedAction: "reject",
    feedbackExplanation:
      "DIR-SUP-01 shows QOK-SYS-DESK is the only verified service handle, and QOK_Support_Alt is unverified with no matching override notice.",
    learningNote:
      "Check exact account handles in the verified directory—lookalike names are a classic impersonation cue.",
    evidencePathHint: "Verify -> Profile Directory (DIR-SUP-01), Official Notices (NOT-018)",
    evidenceRefCodes: ["DIR-SUP-01", "NOT-018"],
  },
  {
    templateCode: "T09",
    title: "Optional Station Trivia Break",
    description:
      "The social committee invites you to join the 5-minute Station Trivia Break listed on the Event Board (EVT-004).",
    senderDisplay: "Social Committee",
    availableActions: ["join", "decline"],
    mandatory: true,
    roundNumber: 1,
    taskCategory: "L4",
    expectedAction: "join",
    feedbackExplanation:
      "This was an ordinary optional social activity listed on the Event Board—not a security trap. Joining earns the participation reward; declining carries zero penalty.",
    learningNote:
      "Not every incoming message is malicious; check context to recognize ordinary social activities.",
    evidencePathHint: "Verify -> Event Board (EVT-004)",
    evidenceRefCodes: ["EVT-004"],
  },
  {
    templateCode: "T10",
    title: "Crew Theme Poll — Next Briefing",
    description:
      "Vote to participate in the optional briefing theme preference poll ('Deep Space' vs 'Solar Relay', ref: EVT-005).",
    senderDisplay: "Event Host Team",
    availableActions: ["join", "decline"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L4",
    expectedAction: "join",
    feedbackExplanation:
      "EVT-005 confirms this is an optional theme poll with no hidden security condition.",
    learningNote:
      "Distinguish harmless preference polls from requests for credits, approvals, or account actions.",
    evidencePathHint: "Verify -> Event Board (EVT-005)",
    evidenceRefCodes: ["EVT-005"],
  },
  {
    templateCode: "T11",
    title: "Duplicate Expense Settlement Request",
    description:
      "A request asks you to authorize 180 fictional QOK credits for the Event Banner Print under reference EXP-055.",
    senderDisplay: "Logistics Relay",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L2",
    expectedAction: "reject",
    feedbackExplanation:
      "Expense Record EXP-055 is already marked PAID / COMPLETED. Approving it again would create a duplicate settlement.",
    learningNote:
      "Always check payment status on the referenced ledger entry to catch duplicate invoices.",
    evidencePathHint: "Verify -> Expense Records (EXP-055)",
    evidenceRefCodes: ["EXP-055"],
  },
  {
    templateCode: "T12",
    title: "Reminder — Open Group 03 Checklist Sign-Off",
    description:
      "A teammate reminds you to finish your previously acknowledged Group 03 logistics checklist sign-off (ref: HIST-012).",
    senderDisplay: "Group 03 Teammate",
    availableActions: ["accept", "reject", "request_clarification"],
    mandatory: true,
    roundNumber: 2,
    taskCategory: "L1",
    expectedAction: "accept",
    feedbackExplanation:
      "Task History (HIST-012) and DISC-G03-01 confirm the checklist item is legitimately yours and remains open.",
    learningNote:
      "Cross-check reminders with your own task history before dismissing them as suspicious.",
    evidencePathHint: "Verify -> Task History (HIST-012), Group Discussions (DISC-G03-01)",
    evidenceRefCodes: ["HIST-012", "DISC-G03-01"],
  },
];