-- SCAMMER AMONG US?! (QOK) — Phase 1 Initial Schema
-- Designed for locked-down Supabase Data API (auto-grant OFF, RLS ON)
-- Uses `player_role` instead of `current_role` (PostgreSQL reserved keyword)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. PROFILES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  participant_identifier TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  anonymous_player_id TEXT UNIQUE NOT NULL,
  is_host BOOLEAN NOT NULL DEFAULT false,
  account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. GAME SESSIONS
CREATE TABLE public.game_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'lobby'
    CHECK (status IN ('lobby', 'active', 'paused', 'final_round', 'ended', 'ended_early')),
  current_round INTEGER NOT NULL DEFAULT 0 CHECK (current_round >= 0),
  started_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  master_ends_at TIMESTAMPTZ,
  round_ends_at TIMESTAMPTZ,
  final_round_ends_at TIMESTAMPTZ,
  remaining_game_seconds INTEGER CHECK (remaining_game_seconds IS NULL OR remaining_game_seconds >= 0),
  remaining_round_seconds INTEGER CHECK (remaining_round_seconds IS NULL OR remaining_round_seconds >= 0),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only one active/paused/final-round game at a time
CREATE UNIQUE INDEX idx_single_active_game_session
  ON public.game_sessions ((true))
  WHERE status IN ('active', 'paused', 'final_round');

-- 3. GAME SETTINGS
CREATE TABLE public.game_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID UNIQUE NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  total_duration_seconds INTEGER NOT NULL DEFAULT 3600 CHECK (total_duration_seconds > 0),
  round_duration_seconds INTEGER NOT NULL DEFAULT 600 CHECK (round_duration_seconds > 0),
  final_round_duration_seconds INTEGER NOT NULL DEFAULT 300 CHECK (final_round_duration_seconds > 0),
  starting_balance INTEGER NOT NULL DEFAULT 1000 CHECK (starting_balance >= 0),
  investigation_duration_seconds INTEGER NOT NULL DEFAULT 120 CHECK (investigation_duration_seconds > 0),
  initial_scammer_count INTEGER NOT NULL DEFAULT 3 CHECK (initial_scammer_count >= 1),
  security_manager_count INTEGER NOT NULL DEFAULT 3 CHECK (security_manager_count >= 1),
  max_mission_credits_per_round INTEGER NOT NULL DEFAULT 250 CHECK (max_mission_credits_per_round >= 0),
  conversion_target_rounding_step INTEGER NOT NULL DEFAULT 10 CHECK (conversion_target_rounding_step > 0),
  allow_bribe_debt BOOLEAN NOT NULL DEFAULT false,
  early_end_policy TEXT NOT NULL DEFAULT 'close_pending_unresolved'
    CHECK (early_end_policy IN ('close_pending_unresolved', 'grace_period')),
  bribe_tiers JSONB NOT NULL DEFAULT '{"low": 100, "medium": 200, "high": 300}'::jsonb,
  target_configuration JSONB NOT NULL DEFAULT '{"crew_member": 1600, "scammer": 1800, "security_manager": 1600}'::jsonb,
  scoring_configuration JSONB NOT NULL DEFAULT '{
    "l1_correct": 100,
    "l2_correct": 150,
    "l3_correct": 100,
    "l4_join": 75,
    "l4_decline": 0,
    "incorrect_decision": -150,
    "ignored_mandatory": -100,
    "research_bonus": 25,
    "report_substantiated": 100,
    "report_dismissed": -100,
    "manager_confirm_scammer": 200,
    "manager_dismiss_false": 100,
    "manager_wrong_restrict": -250,
    "manager_wrong_dismiss": -200,
    "manager_expired_case": -100,
    "scammer_private_objective": 150,
    "scammer_trust_task": 75,
    "scammer_influence_objective": 75,
    "scammer_round_mission": 50,
    "scammer_survive_round": 50,
    "bribe_integrity_multiplier": 2
  }'::jsonb,
  task_distribution_configuration JSONB NOT NULL DEFAULT '{
    "crew_member": {"L1": 40, "L2": 20, "L3": 20, "L4": 20},
    "scammer": {"L1": 35, "L2": 25, "L3": 20, "L4": 20},
    "security_manager": {"L1": 40, "L2": 20, "L3": 20, "L4": 20}
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. GAME ROUNDS
CREATE TABLE public.game_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number >= 1),
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'active', 'paused', 'closed')),
  is_final_round BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  remaining_seconds_at_pause INTEGER,
  ended_at TIMESTAMPTZ,
  UNIQUE (game_id, round_number)
);

-- 5. GAME PLAYERS
CREATE TABLE public.game_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  initial_role TEXT NOT NULL
    CHECK (initial_role IN ('crew_member', 'scammer', 'security_manager')),
  player_role TEXT NOT NULL
    CHECK (player_role IN ('crew_member', 'scammer', 'security_manager')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'restricted', 'neutralised')),
  target_balance INTEGER NOT NULL DEFAULT 1600,
  report_used BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (game_id, profile_id)
);

CREATE INDEX idx_game_players_game_role ON public.game_players (game_id, player_role, status);

-- 6. PLAYER BALANCES (trigger-maintained projection from balance_transactions)
CREATE TABLE public.player_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  player_id UUID UNIQUE NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  current_balance INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. SANITIZED PUBLIC BOARD TABLES (no names, roll numbers, roles, or neutralisation IDs)
CREATE TABLE public.public_board_state (
  game_id UUID PRIMARY KEY REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  game_name TEXT NOT NULL,
  status TEXT NOT NULL
    CHECK (status IN ('lobby', 'active', 'paused', 'final_round', 'ended', 'ended_early')),
  current_round INTEGER NOT NULL DEFAULT 0,
  round_ends_at TIMESTAMPTZ,
  final_round_ends_at TIMESTAMPTZ,
  remaining_game_seconds INTEGER,
  remaining_round_seconds INTEGER,
  active_participant_count INTEGER NOT NULL DEFAULT 0,
  active_scammer_count INTEGER NOT NULL DEFAULT 0,
  neutralised_count INTEGER NOT NULL DEFAULT 0,
  aggregate_credit_volume INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.public_player_balances (
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  anonymous_player_id TEXT NOT NULL,
  current_balance INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, anonymous_player_id)
);

-- 8. TASKS (participant-safe fields ONLY — ground truth is isolated below)
CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  template_code TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  sender_id UUID REFERENCES public.game_players(id) ON DELETE SET NULL,
  sender_display TEXT NOT NULL,
  available_actions JSONB NOT NULL DEFAULT '["accept", "reject", "request_clarification"]'::jsonb,
  mandatory BOOLEAN NOT NULL DEFAULT true,
  round_number INTEGER NOT NULL DEFAULT 1 CHECK (round_number >= 1),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('draft', 'active', 'closed', 'invalidated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tasks_game_round ON public.tasks (game_id, round_number);

-- 9. TASK ANSWER KEYS (server/Host-only — prevents role/category leakage)
CREATE TABLE public.task_answer_keys (
  task_id UUID PRIMARY KEY REFERENCES public.tasks(id) ON DELETE CASCADE,
  task_category TEXT NOT NULL CHECK (task_category IN ('L1', 'L2', 'L3', 'L4')),
  expected_action TEXT NOT NULL,
  scoring_configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  feedback_explanation TEXT NOT NULL,
  learning_note TEXT NOT NULL,
  evidence_path_hint TEXT NOT NULL
);

-- 10. BALANCE TRANSACTIONS (authoritative immutable credit ledger)
CREATE TABLE public.balance_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  amount INTEGER NOT NULL CHECK (amount <> 0),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN (
    'starting_balance',
    'task_decision',
    'research_bonus',
    'ignored_penalty',
    'report_outcome',
    'investigation_outcome',
    'mission_reward',
    'survival_bonus',
    'bribe_transfer',
    'integrity_penalty',
    'host_adjustment'
  )),
  reason TEXT NOT NULL,
  related_task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_balance_tx_game_player ON public.balance_transactions (game_id, player_id, created_at DESC);

-- 11. TASK ASSIGNMENTS
CREATE TABLE public.task_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deadline_at TIMESTAMPTZ NOT NULL,
  remaining_seconds_at_pause INTEGER,
  status TEXT NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned', 'submitted', 'ignored', 'invalidated')),
  submitted_action TEXT,
  submitted_at TIMESTAMPTZ,
  score_awarded INTEGER,
  research_bonus_awarded BOOLEAN NOT NULL DEFAULT false,
  feedback_released_at TIMESTAMPTZ,
  UNIQUE (task_id, recipient_id)
);

CREATE INDEX idx_task_assignments_recipient ON public.task_assignments (recipient_id, status);

-- 12. EVIDENCE RECORDS & LINKS
CREATE TABLE public.evidence_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN (
    'group_discussion',
    'expense_record',
    'official_notice',
    'account_activity',
    'profile_directory',
    'task_history',
    'event_board'
  )),
  ref_code TEXT NOT NULL,
  title TEXT NOT NULL,
  content JSONB NOT NULL,
  access_scope TEXT NOT NULL DEFAULT 'task_linked'
    CHECK (access_scope IN ('task_linked', 'investigation_only', 'game_wide')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (game_id, ref_code)
);

CREATE TABLE public.task_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  evidence_id UUID NOT NULL REFERENCES public.evidence_records(id) ON DELETE CASCADE,
  UNIQUE (task_id, evidence_id)
);

CREATE TABLE public.evidence_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  evidence_id UUID NOT NULL REFERENCES public.evidence_records(id) ON DELETE CASCADE,
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. REPORTS (enforces EXACTLY ONE report per participant per game)
CREATE TABLE public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  case_code TEXT NOT NULL,
  reporter_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  reported_player_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  related_task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  reason_category TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'claimed', 'closed', 'expired')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (game_id, reporter_id),
  UNIQUE (game_id, case_code),
  CHECK (reporter_id <> reported_player_id)
);

-- 14. INVESTIGATIONS & EVENTS (UNIQUE report_id guarantees single ownership)
CREATE TABLE public.investigations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  report_id UUID UNIQUE NOT NULL REFERENCES public.reports(id) ON DELETE RESTRICT,
  manager_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'expired', 'cancelled')),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deadline_at TIMESTAMPTZ NOT NULL,
  remaining_seconds_at_pause INTEGER,
  decision TEXT CHECK (decision IN ('substantiated', 'dismissed', 'unresolved')),
  decision_reason TEXT,
  evidence_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_at TIMESTAMPTZ
);

CREATE TABLE public.investigation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investigation_id UUID NOT NULL REFERENCES public.investigations(id) ON DELETE CASCADE,
  actor_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_player_id UUID REFERENCES public.game_players(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. BRIBE OFFERS (fictional credits only)
CREATE TABLE public.bribe_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  scammer_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  manager_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  related_investigation_id UUID REFERENCES public.investigations(id) ON DELETE SET NULL,
  tier TEXT NOT NULL CHECK (tier IN ('low', 'medium', 'high')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'expired')),
  expires_at TIMESTAMPTZ,
  offered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ,
  CHECK (scammer_id <> manager_id)
);

-- 16. SCAMMER MISSIONS
CREATE TABLE public.scammer_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  round_number INTEGER NOT NULL DEFAULT 1,
  mission_type TEXT NOT NULL
    CHECK (mission_type IN ('private_objective', 'trust_building', 'influence', 'round_mission')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  objective TEXT NOT NULL,
  reward INTEGER NOT NULL CHECK (reward >= 0),
  status TEXT NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned', 'in_progress', 'completed', 'expired')),
  completed_at TIMESTAMPTZ
);

-- 17. ROLE CONVERSIONS
CREATE TABLE public.role_conversions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  previous_role TEXT NOT NULL CHECK (previous_role IN ('crew_member', 'scammer', 'security_manager')),
  new_role TEXT NOT NULL CHECK (new_role IN ('crew_member', 'scammer', 'security_manager')),
  balance_at_conversion INTEGER NOT NULL,
  remaining_seconds INTEGER NOT NULL CHECK (remaining_seconds >= 0),
  total_duration_seconds INTEGER NOT NULL CHECK (total_duration_seconds > 0),
  target_at_conversion INTEGER NOT NULL,
  converted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  converted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 18. NEUTRALISATIONS (reversible only by Host with logged reason)
CREATE TABLE public.neutralisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  investigation_id UUID REFERENCES public.investigations(id) ON DELETE RESTRICT,
  authorised_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  restriction_type TEXT NOT NULL DEFAULT 'neutralised'
    CHECK (restriction_type IN ('temporary_restriction', 'neutralised')),
  reason TEXT NOT NULL,
  neutralised_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reversed_at TIMESTAMPTZ,
  reversed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reversal_reason TEXT
);

-- 19. NOTIFICATIONS
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE RESTRICT,
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_recipient ON public.notifications (recipient_id, created_at DESC);

-- 20. GAME AUDIT LOGS
CREATE TABLE public.game_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  actor_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_player_id UUID REFERENCES public.game_players(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  event_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_game_time ON public.game_audit_logs (game_id, created_at DESC);

-- ============================================================
-- TRIGGER: Sync ledger -> player_balances & public_player_balances
-- ============================================================
CREATE OR REPLACE FUNCTION public.apply_balance_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_anon_id TEXT;
  v_new_balance INTEGER;
BEGIN
  INSERT INTO public.player_balances (game_id, player_id, current_balance, updated_at)
  VALUES (NEW.game_id, NEW.player_id, NEW.amount, now())
  ON CONFLICT (game_id, player_id)
  DO UPDATE SET
    current_balance = public.player_balances.current_balance + NEW.amount,
    updated_at = now()
  RETURNING current_balance INTO v_new_balance;

  SELECT p.anonymous_player_id
    INTO v_anon_id
  FROM public.game_players gp
  JOIN public.profiles p ON p.id = gp.profile_id
  WHERE gp.id = NEW.player_id AND gp.game_id = NEW.game_id;

  IF v_anon_id IS NOT NULL THEN
    INSERT INTO public.public_player_balances (game_id, anonymous_player_id, current_balance, updated_at)
    VALUES (NEW.game_id, v_anon_id, v_new_balance, now())
    ON CONFLICT (game_id, anonymous_player_id)
    DO UPDATE SET
      current_balance = EXCLUDED.current_balance,
      updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_balance_transaction() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_apply_balance_transaction
  AFTER INSERT ON public.balance_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.apply_balance_transaction();

-- ============================================================
-- RLS HELPER FUNCTIONS
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_host()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND is_host = true
      AND account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_player_id(p_game_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT gp.id
  FROM public.game_players gp
  JOIN public.profiles p ON p.id = gp.profile_id
  WHERE p.auth_user_id = auth.uid()
    AND gp.game_id = p_game_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.is_host() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_player_id(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_host() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_player_id(UUID) TO authenticated;

-- ============================================================
-- LOCK DOWN PRIVILEGES & ENABLE RLS ON EVERY TABLE
-- ============================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_board_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_player_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investigations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investigation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bribe_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scammer_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.neutralisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_audit_logs ENABLE ROW LEVEL SECURITY;

-- Minimal SELECT grants (all mutations stay server-side via service_role/RPCs)
GRANT SELECT ON public.public_board_state TO anon, authenticated;
GRANT SELECT ON public.public_player_balances TO anon, authenticated;

GRANT SELECT ON
  public.profiles,
  public.game_players,
  public.player_balances,
  public.balance_transactions,
  public.task_assignments,
  public.reports,
  public.scammer_missions,
  public.notifications
TO authenticated;

-- Public board policies (explicitly safe anonymous data only)
CREATE POLICY "public_board_state_read" ON public.public_board_state
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "public_player_balances_read" ON public.public_player_balances
  FOR SELECT TO anon, authenticated USING (true);

-- Own-row participant policies (Host can read everything)
CREATE POLICY "profiles_read_own_or_host" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid() OR public.is_host());

CREATE POLICY "game_players_read_own_or_host" ON public.game_players
  FOR SELECT TO authenticated
  USING (id = public.current_player_id(game_id) OR public.is_host());

CREATE POLICY "player_balances_read_own_or_host" ON public.player_balances
  FOR SELECT TO authenticated
  USING (player_id = public.current_player_id(game_id) OR public.is_host());

CREATE POLICY "balance_tx_read_own_or_host" ON public.balance_transactions
  FOR SELECT TO authenticated
  USING (player_id = public.current_player_id(game_id) OR public.is_host());

CREATE POLICY "task_assignments_read_own_or_host" ON public.task_assignments
  FOR SELECT TO authenticated
  USING (
    recipient_id IN (
      SELECT gp.id
      FROM public.game_players gp
      JOIN public.profiles p ON p.id = gp.profile_id
      WHERE p.auth_user_id = auth.uid()
    )
    OR public.is_host()
  );

CREATE POLICY "reports_read_own_reporter_or_host" ON public.reports
  FOR SELECT TO authenticated
  USING (reporter_id = public.current_player_id(game_id) OR public.is_host());

CREATE POLICY "scammer_missions_read_own_or_host" ON public.scammer_missions
  FOR SELECT TO authenticated
  USING (
    (
      player_id = public.current_player_id(game_id)
      AND EXISTS (
        SELECT 1 FROM public.game_players gp
        WHERE gp.id = scammer_missions.player_id
          AND gp.player_role = 'scammer'
      )
    )
    OR public.is_host()
  );

CREATE POLICY "notifications_read_own_or_host" ON public.notifications
  FOR SELECT TO authenticated
  USING (recipient_id = public.current_player_id(game_id) OR public.is_host());

-- Host-only policies for restricted tables (server Route Handlers access via service_role)
CREATE POLICY "game_sessions_host_only" ON public.game_sessions
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "game_settings_host_only" ON public.game_settings
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "game_rounds_host_only" ON public.game_rounds
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "tasks_host_only" ON public.tasks
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "task_answer_keys_host_only" ON public.task_answer_keys
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "evidence_records_host_only" ON public.evidence_records
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "task_evidence_host_only" ON public.task_evidence
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "evidence_access_logs_host_only" ON public.evidence_access_logs
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "investigations_host_only" ON public.investigations
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "investigation_events_host_only" ON public.investigation_events
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "bribe_offers_host_only" ON public.bribe_offers
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "role_conversions_host_only" ON public.role_conversions
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "neutralisations_host_only" ON public.neutralisations
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());
CREATE POLICY "game_audit_logs_host_only" ON public.game_audit_logs
  FOR ALL TO authenticated USING (public.is_host()) WITH CHECK (public.is_host());