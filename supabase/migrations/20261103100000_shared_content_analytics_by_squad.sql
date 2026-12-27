-- ═════════════════════════════════════════════════════════════════════════════
-- Partage → stats de vues : filtrer par effectif de rattachement des joueurs.
--
-- get_shared_content_analytics(p_team_id) ne renvoie que les contenus de
-- l'équipe + club-wide, sans dire de quelle équipe est le joueur qui a ouvert.
-- Cette nouvelle RPC renvoie, pour le club de p_team_id, TOUS les contenus
-- auxquels l'appelant a accès (équipes accessibles + club-wide), avec :
--   · content_team_id : équipe du contenu (NULL = club-wide)
--   · player_team_ids : effectifs du joueur (players.team_id ∪ player_teams),
--                       restreints aux équipes accessibles à l'appelant
-- Le client filtre par effectif (défaut = équipe active, une équipe, ou toutes).
-- Un joueur multi-effectifs n'est jamais dupliqué : "toutes" = somme sans doublon.
--
-- L'ancienne RPC est conservée (non cassant). Idempotent.
-- ═════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.get_shared_content_analytics_by_squad(p_team_id UUID)
RETURNS TABLE(
  content_id      UUID,
  content_title   TEXT,
  content_type    TEXT,
  folder_name     TEXT,
  content_team_id UUID,
  player_id       UUID,
  player_name     TEXT,
  player_team_ids UUID[],
  viewed_at       TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_club_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT has_team_access(p_team_id) THEN RETURN; END IF;
  SELECT club_id INTO v_club_id FROM teams WHERE id = p_team_id;

  RETURN QUERY
  SELECT
    sc.id,
    sc.title::TEXT,
    sc.content_type::TEXT,
    scf.name::TEXT,
    sc.team_id,
    p.id,
    (p.first_name || ' ' || p.last_name)::TEXT,
    pt.team_ids,
    v.viewed_at
  FROM shared_content sc
  LEFT JOIN shared_content_folders scf ON scf.id = sc.folder_id
  LEFT JOIN shared_content_views   v   ON v.content_id = sc.id
  LEFT JOIN players                p   ON p.id = v.player_id
  LEFT JOIN LATERAL (
    SELECT COALESCE(array_agg(DISTINCT t.id), ARRAY[]::UUID[]) AS team_ids
    FROM teams t
    WHERE t.club_id = v_club_id
      AND has_team_access(t.id)
      AND (
        t.id = p.team_id
        OR EXISTS (SELECT 1 FROM player_teams x WHERE x.player_id = p.id AND x.team_id = t.id)
      )
  ) pt ON TRUE
  WHERE sc.club_id = v_club_id
    AND (
      (sc.team_id IS NULL)
      OR has_team_access(sc.team_id)
    )
    -- Vue d'un joueur hors de tout effectif accessible : ignorée.
    AND (v.id IS NULL OR cardinality(pt.team_ids) > 0)
  ORDER BY sc.created_at DESC, v.viewed_at DESC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_content_analytics_by_squad(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_content_analytics_by_squad(UUID) TO authenticated;

DO $mig$
BEGIN
  IF has_function_privilege('public', 'public.get_shared_content_analytics_by_squad(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'get_shared_content_analytics_by_squad exécutable par PUBLIC.';
  END IF;
  RAISE NOTICE 'OK : get_shared_content_analytics_by_squad verrouillée.';
END
$mig$;
