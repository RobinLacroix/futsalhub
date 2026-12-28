-- ============================================================
-- Identifiants des gardiens, pour le profil de performance
-- Date : 2026-12-28
--
-- Les percentiles d'un joueur de champ se calculent sans les gardiens. Or la RLS
-- de `players` ne laisse un joueur lire que sa propre fiche : il ne peut pas
-- savoir quels coéquipiers sont gardiens. Cette fonction ne renvoie que des
-- identifiants, déjà présents dans les feuilles de match qu'il lit ; ni nom ni
-- autre donnée de fiche.
--
-- Portée : gardiens de tout le club, car un gardien d'une autre équipe peut
-- figurer sur une feuille de match. Garde de lecture identique à la policy
-- SELECT de `matches` : staff du club ou joueur de l'équipe.
-- Rejouable sans effet de bord.
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_team_goalkeeper_ids(p_team_id UUID)
RETURNS SETOF UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_club_id UUID;
BEGIN
  SELECT t.club_id INTO v_club_id FROM teams t WHERE t.id = p_team_id;

  IF auth.uid() IS NULL OR v_club_id IS NULL OR NOT (
    has_club_access(v_club_id)
    OR EXISTS (SELECT 1 FROM players p
               WHERE p.team_id = p_team_id AND p.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM player_teams pt JOIN players p ON p.id = pt.player_id
               WHERE pt.team_id = p_team_id AND p.user_id = auth.uid())
  ) THEN
    RAISE EXCEPTION 'Accès refusé à cette équipe' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT p.id
    FROM players p
    WHERE lower(p.position) LIKE 'gardien%'
      AND (
        EXISTS (SELECT 1 FROM teams t WHERE t.id = p.team_id AND t.club_id = v_club_id)
        OR EXISTS (SELECT 1 FROM player_teams pt JOIN teams t ON t.id = pt.team_id
                   WHERE pt.player_id = p.id AND t.club_id = v_club_id)
      );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_team_goalkeeper_ids(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_team_goalkeeper_ids(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_team_goalkeeper_ids(UUID) TO authenticated;

-- ── Vérification : échoue si un invariant n'est pas tenu ─────────────────────

DO $check$
BEGIN
  IF has_function_privilege('anon', 'public.get_team_goalkeeper_ids(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'get_team_goalkeeper_ids est appelable sans compte';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.get_team_goalkeeper_ids(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'get_team_goalkeeper_ids n''est pas appelable par un utilisateur connecté';
  END IF;
END
$check$;

NOTIFY pgrst, 'reload schema';
