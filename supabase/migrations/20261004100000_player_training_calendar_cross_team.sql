-- Calendrier de présence d'une fiche joueur : inclure les séances d'une AUTRE équipe
-- où le joueur est convoqué.
--
-- Avant : les fiches (web + mobile, vue joueur et vue coach) chargeaient
-- `trainings WHERE team_id = <équipe active>` puis lisaient attendance[player_id].
-- Une convocation par une autre équipe n'apparaissait donc jamais, et la RLS de `trainings`
-- empêche de toute façon un joueur de lire les séances d'une équipe qui n'est pas la sienne.
--
-- Une seule RPC self/staff-scopée, qui renvoie :
--   - toutes les séances des équipes du joueur (comportement historique, statut 'not_recorded'
--     si rien n'est saisi),
--   - + les séances des autres équipes où il figure dans convoked_players (ou a un statut).

-- Rejouable : le type de retour change (is_convoked), donc DROP avant CREATE.
DROP FUNCTION IF EXISTS public.get_player_training_calendar(UUID, TEXT);

CREATE FUNCTION public.get_player_training_calendar(
  p_player_id UUID,
  p_season    TEXT DEFAULT NULL
)
RETURNS TABLE (
  training_id   UUID,
  training_date TIMESTAMPTZ,
  status        TEXT,
  excused       BOOLEAN,
  team_id       UUID,
  team_name     TEXT,
  is_other_team BOOLEAN,
  is_convoked   BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_team_ids UUID[];
BEGIN
  -- Garde : le joueur lui-même, ou un staff qui a accès à une de ses équipes.
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM players p WHERE p.id = p_player_id AND p.user_id = auth.uid())
    OR has_player_access(p_player_id)
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT x.tid), ARRAY[]::UUID[]) INTO v_team_ids
  FROM (
    SELECT pt.team_id AS tid FROM player_teams pt WHERE pt.player_id = p_player_id
    UNION
    SELECT p.team_id FROM players p WHERE p.id = p_player_id AND p.team_id IS NOT NULL
  ) x
  WHERE x.tid IS NOT NULL;

  RETURN QUERY
  SELECT
    tr.id,
    tr.date,
    COALESCE(tr.attendance->>p_player_id::text, 'not_recorded')::text,
    CASE WHEN tr.attendance_excused ? p_player_id::text
         THEN (tr.attendance_excused->>p_player_id::text)::boolean
         ELSE NULL END,
    tr.team_id,
    t.name::text,
    NOT (tr.team_id = ANY(v_team_ids)),
    -- Convoqué = dans convoked_players, ou statut saisi, ou séance de son équipe sans liste
    -- (liste vide = tout l'effectif, même règle que get_my_calendar_events).
    (
      (tr.attendance ? p_player_id::text)
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(tr.convoked_players, '[]'::jsonb)) AS elem
        WHERE elem->>'id' = p_player_id::text
      )
      OR (
        tr.team_id = ANY(v_team_ids)
        AND COALESCE(jsonb_array_length(tr.convoked_players), 0) = 0
      )
    )
  FROM trainings tr
  JOIN teams t ON t.id = tr.team_id
  WHERE (p_season IS NULL OR tr.season = p_season)
    AND (
      tr.team_id = ANY(v_team_ids)
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(tr.convoked_players, '[]'::jsonb)) AS elem
        WHERE elem->>'id' = p_player_id::text
      )
      OR (tr.attendance ? p_player_id::text)
    )
  ORDER BY tr.date ASC;
END;
$$;

COMMENT ON FUNCTION public.get_player_training_calendar(UUID, TEXT) IS
  'Calendrier de présence d''un joueur : séances de ses équipes + séances d''autres équipes où il est convoqué (is_other_team). Garde : joueur lui-même ou has_player_access.';

REVOKE ALL ON FUNCTION public.get_player_training_calendar(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_player_training_calendar(UUID, TEXT) TO authenticated;

-- Vérification : la fonction existe, n'est pas appelable par anon/PUBLIC.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc WHERE proname = 'get_player_training_calendar' AND pronamespace = 'public'::regnamespace
  ) THEN
    RAISE EXCEPTION 'get_player_training_calendar absente';
  END IF;
  IF has_function_privilege('anon', 'public.get_player_training_calendar(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'get_player_training_calendar appelable par anon';
  END IF;
END $$;
