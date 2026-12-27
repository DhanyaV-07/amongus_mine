-- SCAMMER AMONG US?! (QOK) — Phase 1 Schema Fix
-- Fixes ERROR 42P10 in apply_balance_transaction():
-- public.player_balances originally had UNIQUE (player_id), not UNIQUE (game_id, player_id),
-- causing ON CONFLICT (game_id, player_id) to fail.
-- Also validates that NEW.player_id belongs to NEW.game_id before updating projections.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_player_balances_game_player'
      AND conrelid = 'public.player_balances'::regclass
  ) THEN
    ALTER TABLE public.player_balances
      ADD CONSTRAINT uq_player_balances_game_player UNIQUE (game_id, player_id);
  END IF;
END;
$$;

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
  -- Ensure the player belongs to the transaction's game before writing either projection
  SELECT p.anonymous_player_id
    INTO v_anon_id
  FROM public.game_players gp
  JOIN public.profiles p ON p.id = gp.profile_id
  WHERE gp.id = NEW.player_id
    AND gp.game_id = NEW.game_id;

  IF v_anon_id IS NULL THEN
    RAISE EXCEPTION 'Player % does not belong to game %', NEW.player_id, NEW.game_id
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.player_balances (game_id, player_id, current_balance, updated_at)
  VALUES (NEW.game_id, NEW.player_id, NEW.amount, now())
  ON CONFLICT (game_id, player_id)
  DO UPDATE SET
    current_balance = public.player_balances.current_balance + NEW.amount,
    updated_at = now()
  RETURNING current_balance INTO v_new_balance;

  INSERT INTO public.public_player_balances (game_id, anonymous_player_id, current_balance, updated_at)
  VALUES (NEW.game_id, v_anon_id, v_new_balance, now())
  ON CONFLICT (game_id, anonymous_player_id)
  DO UPDATE SET
    current_balance = EXCLUDED.current_balance,
    updated_at = now();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_balance_transaction() FROM PUBLIC, anon, authenticated;