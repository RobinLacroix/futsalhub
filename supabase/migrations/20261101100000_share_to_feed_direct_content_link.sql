-- ═════════════════════════════════════════════════════════════════════════════
-- Partage dans le fil : le post doit renvoyer directement vers le contenu.
--
-- Avant : share_video_to_feed posait link_url = shared_content.url. Pour un
-- FICHIER (PDF/image/vidéo uploadé), url est NULL → le post n'avait aucun lien,
-- donc aucun bouton dans le fil. Et le texte disait « Nouvelle vidéo » pour
-- tout, y compris un lien ou un fichier.
--
-- Maintenant :
--   · lien / YouTube : link_url = l'URL (inchangé, ouverte directement)
--   · fichier        : link_url = 'shared-content:<uuid>' — sentinelle résolue
--                      côté mobile (URL signée Storage, 1h, générée à
--                      l'ouverture : on ne peut pas la stocker, elle expire)
--   · texte du post adapté au type : vidéo / lien / fichier
--
-- Corps repris de 20260823140000 (garde d'accès team/club-wide, notif push
-- content_shared) ; seuls le texte et link_url changent. Idempotent.
-- ═════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION share_video_to_feed(p_shared_content_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_id       UUID;
  v_club_id       UUID;
  v_title         TEXT;
  v_url           TEXT;
  v_content_type  TEXT;
  v_link          TEXT;
  v_label         TEXT;
  v_post_id       UUID;
  v_first_post_id UUID;
  v_target_team   RECORD;
  v_player        RECORD;
BEGIN
  SELECT team_id, club_id, title, url, content_type
    INTO v_team_id, v_club_id, v_title, v_url, v_content_type
  FROM shared_content WHERE id = p_shared_content_id;

  IF v_club_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF v_team_id IS NOT NULL THEN
    IF NOT has_team_write_access(v_team_id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'forbidden');
    END IF;
  ELSE
    IF NOT is_club_admin(v_club_id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'forbidden');
    END IF;
  END IF;

  IF v_content_type = 'file' THEN
    v_link  := 'shared-content:' || p_shared_content_id::text;
    v_label := 'Nouveau fichier';
  ELSIF v_content_type = 'youtube' THEN
    v_link  := v_url;
    v_label := 'Nouvelle vidéo';
  ELSE
    v_link  := v_url;
    v_label := 'Nouveau lien';
  END IF;

  FOR v_target_team IN
    SELECT id FROM teams
    WHERE (v_team_id IS NOT NULL AND id = v_team_id)
       OR (v_team_id IS NULL AND club_id = v_club_id)
  LOOP
    INSERT INTO team_posts (team_id, author_user_id, content, post_type, link_url)
    VALUES (v_target_team.id, auth.uid(), v_label || ' : ' || v_title, 'video', v_link)
    RETURNING id INTO v_post_id;

    IF v_first_post_id IS NULL THEN
      v_first_post_id := v_post_id;
    END IF;

    FOR v_player IN
      SELECT DISTINCT p.user_id
      FROM players p
      LEFT JOIN player_teams pt ON pt.player_id = p.id
      WHERE (p.team_id = v_target_team.id OR pt.team_id = v_target_team.id)
        AND p.status = 'active'
        AND p.user_id IS NOT NULL
    LOOP
      INSERT INTO public.notifications (user_id, type, title, body, data)
      VALUES (
        v_player.user_id, 'content_shared',
        'Nouveau contenu partagé',
        v_title,
        jsonb_build_object('type', 'content_shared', 'team_id', v_target_team.id::text, 'post_id', v_post_id::text)
      );
    END LOOP;
  END LOOP;

  IF v_first_post_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_target_team');
  END IF;

  RETURN jsonb_build_object('success', true, 'post_id', v_first_post_id);
END;
$$;

REVOKE ALL ON FUNCTION share_video_to_feed(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION share_video_to_feed(UUID) TO authenticated;

DO $mig$
BEGIN
  IF has_function_privilege('public', 'share_video_to_feed(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'share_video_to_feed encore exécutable par PUBLIC après migration.';
  END IF;
  RAISE NOTICE 'OK : share_video_to_feed pose un lien direct (fichier inclus).';
END
$mig$;
