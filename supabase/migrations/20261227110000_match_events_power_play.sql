-- Jeu à 5 (gardien volant) : quatre nouveaux types d'action.
--
--   power_play_start / power_play_end                    : nous jouons à 5
--   opponent_power_play_start / opponent_power_play_end  : l'adversaire joue à 5
--
-- `player_id` reste vide, `players_on_field` porte la composition du moment.
-- Le temps joué et les buts se déduisent des actions saisies entre les deux.
--
-- La liste vit à deux endroits, tous deux repris ici : la contrainte CHECK de la
-- table, puis la RPC `insert_match_event`. Pour la RPC, seule la liste change par
-- rapport à `20261227100000_insert_match_event_allow_substitution.sql` : même
-- signature, donc OR REPLACE suffit et les droits sont conservés.
--
-- Rejouable sans risque. Aucune donnée existante n'est modifiée.

BEGIN;

DO $$
DECLARE
  v_constraint text;
BEGIN
  SELECT conname INTO v_constraint
  FROM pg_constraint
  WHERE conrelid = 'match_events'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%event_type%'
  LIMIT 1;

  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE match_events DROP CONSTRAINT %I', v_constraint);
  END IF;
END $$;

-- NOT VALID : s'applique aux nouvelles lignes uniquement, évite l'échec sur données historiques.
ALTER TABLE match_events
  ADD CONSTRAINT match_events_event_type_check
  CHECK (event_type IN (
    'goal', 'shot', 'shot_on_target', 'recovery',
    'yellow_card', 'red_card', 'assist', 'ball_loss',
    'opponent_goal', 'opponent_shot', 'opponent_shot_on_target',
    'substitution',
    'power_play_start', 'power_play_end',
    'opponent_power_play_start', 'opponent_power_play_end'
  )) NOT VALID;

CREATE OR REPLACE FUNCTION insert_match_event(
  p_match_id UUID,
  p_event_type TEXT,
  p_match_time_seconds INTEGER,
  p_half INTEGER,
  p_player_id UUID DEFAULT NULL,
  p_players_on_field JSONB DEFAULT '[]'::jsonb,
  p_location_x double precision DEFAULT NULL,
  p_location_y double precision DEFAULT NULL,
  p_goal_type TEXT DEFAULT NULL,
  -- FALSE = le client écrit lui-même le tir cadré apparié (comportement
  -- historique, clients déjà installés). TRUE = la RPC s'en charge, dans la
  -- même transaction.
  p_write_pair BOOLEAN DEFAULT FALSE
)
RETURNS match_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_club_id UUID;
  v_team_id UUID;
  v_result  match_events;
  v_paired  TEXT;
BEGIN
  IF p_half IS NULL OR p_half NOT IN (1, 2) THEN
    RAISE EXCEPTION 'half doit être 1 ou 2 (reçu: %)', p_half;
  END IF;

  IF p_event_type IS NULL OR p_event_type NOT IN (
    'goal', 'shot', 'shot_on_target', 'recovery',
    'yellow_card', 'red_card', 'assist', 'ball_loss',
    'opponent_goal', 'opponent_shot', 'opponent_shot_on_target',
    'substitution',
    'power_play_start', 'power_play_end',
    'opponent_power_play_start', 'opponent_power_play_end'
  ) THEN
    RAISE EXCEPTION 'event_type inconnu pour match_events: %', p_event_type;
  END IF;

  SELECT m.team_id, t.club_id INTO v_team_id, v_club_id
  FROM matches m
  LEFT JOIN teams t ON t.id = m.team_id
  WHERE m.id = p_match_id;

  IF v_team_id IS NULL AND v_club_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM matches WHERE id = p_match_id) THEN
      RAISE EXCEPTION 'Match introuvable';
    ELSE
      RAISE EXCEPTION 'Le match n''est pas associé à une équipe. Associez une équipe au match.';
    END IF;
  END IF;

  IF v_club_id IS NULL THEN
    RAISE EXCEPTION 'L''équipe du match n''est pas associée à un club.';
  END IF;

  IF NOT has_team_write_access(v_team_id) THEN
    RAISE EXCEPTION 'Accès refusé: vous n''avez pas les droits d''écriture sur cette équipe';
  END IF;

  IF p_goal_type IS NOT NULL AND p_event_type NOT IN ('goal', 'opponent_goal') THEN
    RAISE EXCEPTION 'goal_type ne peut être renseigné que pour les événements goal ou opponent_goal';
  END IF;

  INSERT INTO match_events (
    match_id, team_id, event_type, match_time_seconds, half,
    player_id, players_on_field, location_x, location_y, goal_type
  )
  VALUES (
    p_match_id, v_team_id, p_event_type, p_match_time_seconds, p_half,
    p_player_id, COALESCE(p_players_on_field, '[]'::jsonb),
    p_location_x, p_location_y, p_goal_type
  )
  RETURNING * INTO v_result;

  -- ── Tir cadré apparié ──────────────────────────────────────────────────────
  --
  -- Même coordonnée exacte que le but (match, mi-temps, seconde) et même
  -- `players_on_field` : c'est ce qui rend le `+/-T` cohérent, et c'est aussi
  -- l'empreinte sur laquelle le diagnostic d'appariement s'appuie.
  --
  -- Le côté adverse ne porte pas de joueur : on ne suit pas l'effectif adverse.
  -- Miroir exact de `PAIRED_EVENT` dans `mobile/components/recorder/recorderModel.ts`.
  --
  -- `backfill_reason` reste NULL : cette ligne est écrite au moment de l'action,
  -- elle est observée, pas déduite.
  IF p_write_pair THEN
    v_paired := CASE p_event_type
                  WHEN 'goal'          THEN 'shot_on_target'
                  WHEN 'opponent_goal' THEN 'opponent_shot_on_target'
                END;

    IF v_paired IS NOT NULL THEN
      INSERT INTO match_events (
        match_id, team_id, event_type, match_time_seconds, half,
        player_id, players_on_field
      )
      VALUES (
        p_match_id, v_team_id, v_paired, p_match_time_seconds, p_half,
        CASE WHEN p_event_type = 'goal' THEN p_player_id ELSE NULL END,
        COALESCE(p_players_on_field, '[]'::jsonb)
      );
    END IF;
  END IF;

  -- On renvoie le but, pas l'apparié : c'est le contrat historique de la RPC.
  RETURN v_result;
END;
$$;

COMMIT;
