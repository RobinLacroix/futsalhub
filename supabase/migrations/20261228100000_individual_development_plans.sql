-- Plan individuel du joueur (lot 1)
-- Spec : docs/superpowers/specs/2026-12-27-suivi-individuel-semaine-staff-design.md §6
--
-- Les six tables sont fermées : RLS active, AUCUNE policy, droits retirés à anon
-- et authenticated. Tout passe par les RPC ci-dessous. Une policy RLS filtre des
-- lignes, pas des colonnes : elle ne saurait pas dire « ce coach voit que le
-- joueur a répondu, mais pas encore ce qu'il a répondu ».
--
-- Rejouable en entier. À encadrer par BEGIN; / COMMIT; dans le SQL Editor.

-- ── §1 Tables ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.development_cycles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id      uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  season       text NOT NULL,
  starts_on    date NOT NULL,
  midpoint_on  date NOT NULL,
  ends_on      date NOT NULL,
  closed_at    timestamptz,
  created_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT development_cycles_dates CHECK (starts_on < midpoint_on AND midpoint_on < ends_on)
);

CREATE TABLE IF NOT EXISTS public.development_cycle_teams (
  cycle_id uuid NOT NULL REFERENCES public.development_cycles(id) ON DELETE CASCADE,
  team_id  uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  PRIMARY KEY (cycle_id, team_id)
);
CREATE INDEX IF NOT EXISTS development_cycle_teams_team_idx ON public.development_cycle_teams (team_id);

CREATE TABLE IF NOT EXISTS public.player_plans (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id           uuid NOT NULL REFERENCES public.development_cycles(id) ON DELETE CASCADE,
  player_id          uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  role_title         text NOT NULL DEFAULT '' CHECK (char_length(role_title) <= 60),
  with_ball          text[] NOT NULL DEFAULT '{}' CHECK (cardinality(with_ball) <= 3),
  without_ball       text[] NOT NULL DEFAULT '{}' CHECK (cardinality(without_ball) <= 3),
  strengths          text[] NOT NULL DEFAULT '{}' CHECK (cardinality(strengths) <= 2),
  status             text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'shared', 'closed')),
  -- Verrou optimiste : deux coachs peuvent ouvrir le même plan.
  version            integer NOT NULL DEFAULT 1,
  shared_at          timestamptz,
  acknowledged_at    timestamptz,
  midpoint_opened_at timestamptz,
  final_opened_at    timestamptz,
  closed_at          timestamptz,
  -- Remplies seulement pour un joueur décalé (blessure, arrivée en cours de cycle).
  starts_on          date,
  ends_on            date,
  created_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, player_id),
  CONSTRAINT player_plans_dates CHECK (
    (starts_on IS NULL AND ends_on IS NULL)
    OR (starts_on IS NOT NULL AND ends_on IS NOT NULL AND starts_on < ends_on)
  )
);
CREATE INDEX IF NOT EXISTS player_plans_player_idx ON public.player_plans (player_id);

CREATE TABLE IF NOT EXISTS public.player_plan_objectives (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id          uuid NOT NULL REFERENCES public.player_plans(id) ON DELETE CASCADE,
  -- La limite de deux axes est ici, pas dans l'interface.
  position         smallint NOT NULL CHECK (position IN (1, 2)),
  title            text NOT NULL DEFAULT '' CHECK (char_length(title) <= 80),
  principle        text CHECK (char_length(principle) <= 80),
  criterion        text NOT NULL DEFAULT '' CHECK (char_length(criterion) <= 200),
  player_action    text NOT NULL DEFAULT '' CHECK (char_length(player_action) <= 200),
  staff_commitment text NOT NULL DEFAULT '' CHECK (char_length(staff_commitment) <= 200),
  outcome          text CHECK (outcome IN ('acquired', 'continued', 'replaced')),
  UNIQUE (plan_id, position)
);

CREATE TABLE IF NOT EXISTS public.player_objective_reviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  objective_id   uuid NOT NULL REFERENCES public.player_plan_objectives(id) ON DELETE CASCADE,
  moment         text NOT NULL CHECK (moment IN ('midpoint', 'final')),
  author_kind    text NOT NULL CHECK (author_kind IN ('player', 'staff')),
  author_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  level          smallint NOT NULL CHECK (level BETWEEN 1 AND 4),
  comment        text CHECK (char_length(comment) <= 300),
  published_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (objective_id, moment, author_kind)
);

CREATE TABLE IF NOT EXISTS public.player_plan_staff_notes (
  plan_id    uuid PRIMARY KEY REFERENCES public.player_plans(id) ON DELETE CASCADE,
  note       text NOT NULL DEFAULT '' CHECK (char_length(note) <= 4000),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $mig$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['development_cycles', 'development_cycle_teams', 'player_plans',
                           'player_plan_objectives', 'player_objective_reviews', 'player_plan_staff_notes']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END
$mig$;

-- ── §2 Gardes ────────────────────────────────────────────────────────────────

-- Pendant en écriture de has_player_access, qui accepte `viewer`.
CREATE OR REPLACE FUNCTION public.has_player_write_access(p_player_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM players p
    WHERE p.id = p_player_id AND p.team_id IS NOT NULL AND has_team_write_access(p.team_id)
  ) OR EXISTS (
    SELECT 1 FROM player_teams pt
    WHERE pt.player_id = p_player_id AND has_team_write_access(pt.team_id)
  );
$$;

-- Verrouille le plan et vérifie le droit d'écriture. Même message si le plan
-- n'existe pas ou s'il est interdit : on ne confirme pas l'existence d'un id.
CREATE OR REPLACE FUNCTION public._plan_for_staff(p_plan_id uuid)
RETURNS public.player_plans
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v player_plans;
BEGIN
  SELECT * INTO v FROM player_plans WHERE id = p_plan_id FOR UPDATE;
  IF v.id IS NULL OR NOT has_player_write_access(v.player_id) THEN
    RAISE EXCEPTION 'Plan introuvable' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public._player_in_cycle(p_cycle_id uuid, p_player_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM development_cycle_teams ct
    WHERE ct.cycle_id = p_cycle_id
      AND (EXISTS (SELECT 1 FROM players p WHERE p.id = p_player_id AND p.team_id = ct.team_id)
        OR EXISTS (SELECT 1 FROM player_teams pt WHERE pt.player_id = p_player_id AND pt.team_id = ct.team_id))
  );
$$;

-- Texte volontairement neutre : une notification s'affiche écran verrouillé.
CREATE OR REPLACE FUNCTION public._notify_plan(p_plan_id uuid, p_type text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  INSERT INTO notifications (user_id, type, title, body, data)
  SELECT p.user_id, p_type,
         CASE p_type WHEN 'plan_shared' THEN 'Ton plan est disponible' ELSE 'Ton point est ouvert' END,
         CASE p_type WHEN 'plan_shared' THEN 'Ouvre Ma fiche pour le lire.' ELSE 'Situe-toi sur tes axes, en une minute.' END,
         jsonb_build_object('type', p_type, 'plan_id', pp.id)
  FROM player_plans pp JOIN players p ON p.id = pp.player_id
  WHERE pp.id = p_plan_id AND p.user_id IS NOT NULL AND _notif_enabled(p.user_id, p_type);
$$;

-- ── §3 Cycles ────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.save_development_cycle(
  p_cycle_id uuid, p_name text, p_season text,
  p_starts_on date, p_midpoint_on date, p_ends_on date, p_team_ids uuid[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_club uuid;
  v_id   uuid := p_cycle_id;
  v_team uuid;
  v_all  uuid[];
BEGIN
  IF p_team_ids IS NULL OR cardinality(p_team_ids) = 0 OR array_position(p_team_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Choisis au moins une équipe';
  END IF;
  IF (p_starts_on < p_midpoint_on AND p_midpoint_on < p_ends_on) IS NOT TRUE THEN
    RAISE EXCEPTION 'Le point à mi-parcours doit tomber entre le début et la fin';
  END IF;

  v_all := p_team_ids;
  IF v_id IS NOT NULL THEN
    -- Modifier un cycle suppose le droit sur ses équipes actuelles ET futures.
    v_all := v_all || ARRAY(SELECT team_id FROM development_cycle_teams WHERE cycle_id = v_id);
  END IF;
  FOREACH v_team IN ARRAY v_all LOOP
    IF NOT has_team_write_access(v_team) THEN
      RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  IF (SELECT count(DISTINCT club_id) FROM teams WHERE id = ANY (p_team_ids)) <> 1 THEN
    RAISE EXCEPTION 'Les équipes doivent appartenir au même club';
  END IF;
  SELECT club_id INTO v_club FROM teams WHERE id = p_team_ids[1];

  -- Sérialise les créations du club : deux coachs ne créent pas deux cycles qui se chevauchent.
  PERFORM 1 FROM clubs WHERE id = v_club FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM development_cycles c JOIN development_cycle_teams ct ON ct.cycle_id = c.id
    WHERE ct.team_id = ANY (p_team_ids) AND c.closed_at IS NULL
      AND c.id IS DISTINCT FROM v_id
      AND daterange(c.starts_on, c.ends_on, '[]') && daterange(p_starts_on, p_ends_on, '[]')
  ) THEN
    RAISE EXCEPTION 'Une de ces équipes a déjà un cycle sur ces dates';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO development_cycles (club_id, name, season, starts_on, midpoint_on, ends_on, created_by)
    VALUES (v_club, btrim(p_name), p_season, p_starts_on, p_midpoint_on, p_ends_on, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE development_cycles
    SET name = btrim(p_name), starts_on = p_starts_on, midpoint_on = p_midpoint_on, ends_on = p_ends_on
    WHERE id = v_id AND club_id = v_club AND closed_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cycle introuvable ou terminé' USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM development_cycle_teams WHERE cycle_id = v_id AND team_id <> ALL (p_team_ids);
  INSERT INTO development_cycle_teams (cycle_id, team_id)
  SELECT DISTINCT v_id, unnest(p_team_ids) ON CONFLICT DO NOTHING;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_team_development_cycles(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT has_team_write_access(p_team_id) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'season', c.season,
      'starts_on', c.starts_on, 'midpoint_on', c.midpoint_on, 'ends_on', c.ends_on,
      'closed_at', c.closed_at,
      'team_ids', (SELECT jsonb_agg(x.team_id) FROM development_cycle_teams x WHERE x.cycle_id = c.id)
    ) ORDER BY c.starts_on DESC), '[]'::jsonb)
    FROM development_cycles c JOIN development_cycle_teams ct ON ct.cycle_id = c.id
    WHERE ct.team_id = p_team_id
  );
END;
$$;

-- Une ligne par joueur que l'appelant peut suivre. Les niveaux n'y figurent pas :
-- cette vue sert à savoir quoi faire, pas à classer.
CREATE OR REPLACE FUNCTION public.get_cycle_overview(p_cycle_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM development_cycle_teams ct
                 WHERE ct.cycle_id = p_cycle_id AND has_team_write_access(ct.team_id)) THEN
    RAISE EXCEPTION 'Cycle introuvable' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'player_id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
      'number', p.number, 'position', p.position,
      'has_account', p.user_id IS NOT NULL,
      'plan_id', pp.id, 'status', pp.status,
      'shared_at', pp.shared_at, 'acknowledged_at', pp.acknowledged_at,
      'midpoint_opened_at', pp.midpoint_opened_at, 'final_opened_at', pp.final_opened_at,
      'starts_on', pp.starts_on, 'ends_on', pp.ends_on,
      'objectives', o.titles,
      'midpoint', r.midpoint, 'final', r.final
    ) ORDER BY p.last_name, p.first_name), '[]'::jsonb)
    FROM players p
    LEFT JOIN player_plans pp ON pp.player_id = p.id AND pp.cycle_id = p_cycle_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(ob.title ORDER BY ob.position), '[]'::jsonb) AS titles
      FROM player_plan_objectives ob WHERE ob.plan_id = pp.id
    ) o ON true
    LEFT JOIN LATERAL (
      SELECT
        jsonb_build_object(
          'player_done', COALESCE(bool_and(pm.id IS NOT NULL), false),
          'staff_done',  COALESCE(bool_and(sm.id IS NOT NULL), false),
          'published',   COALESCE(bool_and(sm.published_at IS NOT NULL), false),
          -- NULL tant que les deux avis n'existent pas : sinon l'écart trahirait l'avis masqué.
          'max_gap',     max(abs(pm.level - sm.level))) AS midpoint,
        jsonb_build_object(
          'player_done', COALESCE(bool_and(pf.id IS NOT NULL), false),
          'staff_done',  COALESCE(bool_and(sf.id IS NOT NULL), false),
          'published',   COALESCE(bool_and(sf.published_at IS NOT NULL), false),
          'max_gap',     max(abs(pf.level - sf.level))) AS final
      FROM player_plan_objectives ob
      LEFT JOIN player_objective_reviews pm ON pm.objective_id = ob.id AND pm.moment = 'midpoint' AND pm.author_kind = 'player'
      LEFT JOIN player_objective_reviews sm ON sm.objective_id = ob.id AND sm.moment = 'midpoint' AND sm.author_kind = 'staff'
      LEFT JOIN player_objective_reviews pf ON pf.objective_id = ob.id AND pf.moment = 'final' AND pf.author_kind = 'player'
      LEFT JOIN player_objective_reviews sf ON sf.objective_id = ob.id AND sf.moment = 'final' AND sf.author_kind = 'staff'
      WHERE ob.plan_id = pp.id
    ) r ON true
    WHERE has_player_write_access(p.id)
      AND (pp.id IS NOT NULL OR (p.status IS DISTINCT FROM 'left' AND _player_in_cycle(p_cycle_id, p.id)))
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.close_development_cycle(p_cycle_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM development_cycle_teams WHERE cycle_id = p_cycle_id)
     OR EXISTS (SELECT 1 FROM development_cycle_teams
                WHERE cycle_id = p_cycle_id AND NOT has_team_write_access(team_id)) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM player_plans WHERE cycle_id = p_cycle_id AND status = 'shared') THEN
    RAISE EXCEPTION 'Des plans sont encore en cours : fais leur bilan avant de terminer le cycle';
  END IF;
  UPDATE development_cycles SET closed_at = now() WHERE id = p_cycle_id AND closed_at IS NULL;
END;
$$;

-- ── §4 Plan, côté staff ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.start_player_plan(p_cycle_id uuid, p_player_id uuid, p_copy_previous boolean)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_id   uuid;
  v_prev player_plans;
BEGIN
  IF NOT has_player_write_access(p_player_id) OR NOT _player_in_cycle(p_cycle_id, p_player_id) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM development_cycles WHERE id = p_cycle_id AND closed_at IS NULL) THEN
    RAISE EXCEPTION 'Ce cycle est terminé';
  END IF;

  INSERT INTO player_plans (cycle_id, player_id, created_by)
  VALUES (p_cycle_id, p_player_id, auth.uid())
  ON CONFLICT (cycle_id, player_id) DO NOTHING
  RETURNING id INTO v_id;
  -- Déjà créé (double appui, autre coach) : on rend l'existant sans l'écraser.
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM player_plans WHERE cycle_id = p_cycle_id AND player_id = p_player_id;
    RETURN v_id;
  END IF;

  IF p_copy_previous THEN
    SELECT pp.* INTO v_prev
    FROM player_plans pp JOIN development_cycles c ON c.id = pp.cycle_id
    WHERE pp.player_id = p_player_id AND pp.id <> v_id AND pp.status <> 'draft'
    ORDER BY c.starts_on DESC LIMIT 1;
    IF v_prev.id IS NOT NULL THEN
      UPDATE player_plans SET role_title = v_prev.role_title, with_ball = v_prev.with_ball,
             without_ball = v_prev.without_ball, strengths = v_prev.strengths
      WHERE id = v_id;
      -- Seuls les axes « à poursuivre » sont reportés.
      INSERT INTO player_plan_objectives (plan_id, position, title, principle, criterion, player_action, staff_commitment)
      SELECT v_id, row_number() OVER (ORDER BY position), title, principle, criterion, player_action, staff_commitment
      FROM player_plan_objectives WHERE plan_id = v_prev.id AND outcome = 'continued';
    END IF;
  END IF;
  RETURN v_id;
END;
$$;

-- p_payload : { role_title, with_ball[], without_ball[], strengths[], starts_on, ends_on,
--               objectives: [{ title, principle, criterion, player_action, staff_commitment }] }
-- Renvoie la nouvelle version.
CREATE OR REPLACE FUNCTION public.save_player_plan(p_plan_id uuid, p_version integer, p_payload jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan    player_plans;
  v_objs    jsonb := COALESCE(p_payload->'objectives', '[]'::jsonb);
  v_changed boolean;
  v_version integer;
BEGIN
  v_plan := _plan_for_staff(p_plan_id);
  IF v_plan.status = 'closed' THEN RAISE EXCEPTION 'Ce plan est terminé'; END IF;
  IF v_plan.version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'Ce plan a été modifié ailleurs' USING ERRCODE = 'PT409';  -- PostgREST répond 409 ; 40001 risquerait d'être rejoué par le serveur
  END IF;
  IF jsonb_array_length(v_objs) > 2 THEN RAISE EXCEPTION 'Deux axes maximum'; END IF;

  -- Un axe déjà évalué ne change plus de sens : son titre et son critère sont figés.
  IF EXISTS (
    SELECT 1 FROM player_plan_objectives o
    LEFT JOIN jsonb_array_elements(v_objs) WITH ORDINALITY n(obj, pos) ON n.pos = o.position
    WHERE o.plan_id = p_plan_id
      AND EXISTS (SELECT 1 FROM player_objective_reviews r WHERE r.objective_id = o.id)
      AND (n.obj IS NULL
           OR btrim(COALESCE(n.obj->>'title', '')) <> o.title
           OR btrim(COALESCE(n.obj->>'criterion', '')) <> o.criterion)
  ) THEN
    RAISE EXCEPTION 'Cet axe a déjà un avis : son titre et son critère ne changent plus';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM (SELECT * FROM player_plan_objectives WHERE plan_id = p_plan_id) o
    FULL JOIN jsonb_array_elements(v_objs) WITH ORDINALITY n(obj, pos) ON n.pos = o.position
    WHERE o.id IS NULL OR n.obj IS NULL
       OR btrim(COALESCE(n.obj->>'title', '')) <> o.title
       OR btrim(COALESCE(n.obj->>'criterion', '')) <> o.criterion
  ) INTO v_changed;

  UPDATE player_plans SET
    role_title   = btrim(COALESCE(p_payload->>'role_title', '')),
    with_ball    = ARRAY(SELECT btrim(x) FROM jsonb_array_elements_text(COALESCE(p_payload->'with_ball', '[]')) x WHERE btrim(x) <> ''),
    without_ball = ARRAY(SELECT btrim(x) FROM jsonb_array_elements_text(COALESCE(p_payload->'without_ball', '[]')) x WHERE btrim(x) <> ''),
    strengths    = ARRAY(SELECT btrim(x) FROM jsonb_array_elements_text(COALESCE(p_payload->'strengths', '[]')) x WHERE btrim(x) <> ''),
    starts_on    = (p_payload->>'starts_on')::date,
    ends_on      = (p_payload->>'ends_on')::date,
    acknowledged_at = CASE WHEN v_changed THEN NULL ELSE acknowledged_at END,
    version      = version + 1,
    updated_at   = now()
  WHERE id = p_plan_id
  RETURNING version INTO v_version;

  DELETE FROM player_plan_objectives WHERE plan_id = p_plan_id AND position > jsonb_array_length(v_objs);
  INSERT INTO player_plan_objectives (plan_id, position, title, principle, criterion, player_action, staff_commitment)
  SELECT p_plan_id, n.pos, btrim(COALESCE(n.obj->>'title', '')), NULLIF(btrim(COALESCE(n.obj->>'principle', '')), ''),
         btrim(COALESCE(n.obj->>'criterion', '')), btrim(COALESCE(n.obj->>'player_action', '')),
         btrim(COALESCE(n.obj->>'staff_commitment', ''))
  FROM jsonb_array_elements(v_objs) WITH ORDINALITY n(obj, pos)
  ON CONFLICT (plan_id, position) DO UPDATE SET
    title = EXCLUDED.title, principle = EXCLUDED.principle, criterion = EXCLUDED.criterion,
    player_action = EXCLUDED.player_action, staff_commitment = EXCLUDED.staff_commitment;

  IF v_plan.status = 'shared' THEN
    PERFORM _assert_plan_complete(p_plan_id);
    IF v_changed THEN PERFORM _notify_plan(p_plan_id, 'plan_shared'); END IF;
  END IF;
  RETURN v_version;
END;
$$;

CREATE OR REPLACE FUNCTION public._assert_plan_complete(p_plan_id uuid)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM player_plans WHERE id = p_plan_id AND role_title = '') THEN
    RAISE EXCEPTION 'Il manque le rôle du joueur';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM player_plan_objectives WHERE plan_id = p_plan_id) THEN
    RAISE EXCEPTION 'Il manque au moins un axe';
  END IF;
  IF EXISTS (SELECT 1 FROM player_plan_objectives WHERE plan_id = p_plan_id AND (title = '' OR criterion = '')) THEN
    RAISE EXCEPTION 'Chaque axe a besoin d''un titre et d''un critère observable';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_plan_staff_note(p_plan_id uuid, p_note text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM _plan_for_staff(p_plan_id);
  INSERT INTO player_plan_staff_notes (plan_id, note, updated_by) VALUES (p_plan_id, COALESCE(p_note, ''), auth.uid())
  ON CONFLICT (plan_id) DO UPDATE SET note = EXCLUDED.note, updated_by = EXCLUDED.updated_by, updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.share_player_plan(p_plan_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_plan player_plans;
BEGIN
  v_plan := _plan_for_staff(p_plan_id);
  IF v_plan.status <> 'draft' THEN RETURN; END IF;  -- double appui : pas de seconde notification
  PERFORM _assert_plan_complete(p_plan_id);
  UPDATE player_plans SET status = 'shared', shared_at = now(), updated_at = now() WHERE id = p_plan_id;
  PERFORM _notify_plan(p_plan_id, 'plan_shared');
END;
$$;

-- p_plan_id NULL : tous les plans partagés du cycle, sauf les joueurs décalés.
CREATE OR REPLACE FUNCTION public.open_plan_review(p_cycle_id uuid, p_moment text, p_plan_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  IF p_moment IS NULL OR p_moment NOT IN ('midpoint', 'final') THEN RAISE EXCEPTION 'Moment inconnu'; END IF;
  FOR r IN
    SELECT id FROM player_plans
    WHERE cycle_id = p_cycle_id AND status = 'shared'
      AND CASE WHEN p_plan_id IS NULL THEN starts_on IS NULL ELSE id = p_plan_id END
      AND CASE p_moment WHEN 'midpoint' THEN midpoint_opened_at ELSE final_opened_at END IS NULL
      AND has_player_write_access(player_id)
    FOR UPDATE
  LOOP
    UPDATE player_plans SET
      midpoint_opened_at = CASE WHEN p_moment = 'midpoint' THEN now() ELSE midpoint_opened_at END,
      final_opened_at    = CASE WHEN p_moment = 'final'    THEN now() ELSE final_opened_at END
    WHERE id = r.id;
    PERFORM _notify_plan(r.id, 'plan_review_due');
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- Dès que les deux avis existent, ils sont figés : chacun a été donné sans connaître l'autre.
CREATE OR REPLACE FUNCTION public._review_locked(p_objective_id uuid, p_moment text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT count(*) = 2 OR COALESCE(bool_or(published_at IS NOT NULL), false)
  FROM player_objective_reviews WHERE objective_id = p_objective_id AND moment = p_moment;
$$;

CREATE OR REPLACE FUNCTION public._save_objective_review(
  p_objective_id uuid, p_moment text, p_kind text, p_level integer, p_comment text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_plan player_plans;
BEGIN
  SELECT pp.* INTO v_plan FROM player_plans pp
  JOIN player_plan_objectives o ON o.plan_id = pp.id WHERE o.id = p_objective_id FOR UPDATE OF pp;
  IF v_plan.status <> 'shared' THEN RAISE EXCEPTION 'Ce plan n''est pas en cours'; END IF;
  IF p_moment IS NULL OR p_moment NOT IN ('midpoint', 'final') THEN RAISE EXCEPTION 'Moment inconnu'; END IF;
  IF (CASE p_moment WHEN 'midpoint' THEN v_plan.midpoint_opened_at ELSE v_plan.final_opened_at END) IS NULL THEN
    RAISE EXCEPTION 'Ce point n''est pas ouvert';
  END IF;
  IF _review_locked(p_objective_id, p_moment) THEN
    RAISE EXCEPTION 'Les avis de cet axe sont figés';
  END IF;
  INSERT INTO player_objective_reviews (objective_id, moment, author_kind, author_user_id, level, comment)
  VALUES (p_objective_id, p_moment, p_kind, auth.uid(), p_level, NULLIF(btrim(COALESCE(p_comment, '')), ''))
  ON CONFLICT (objective_id, moment, author_kind) DO UPDATE SET
    level = EXCLUDED.level, comment = EXCLUDED.comment, author_user_id = EXCLUDED.author_user_id, updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_staff_objective_review(
  p_objective_id uuid, p_moment text, p_level integer, p_comment text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM _plan_for_staff((SELECT plan_id FROM player_plan_objectives WHERE id = p_objective_id));
  PERFORM _save_objective_review(p_objective_id, p_moment, 'staff', p_level, p_comment);
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_plan_review(p_plan_id uuid, p_moment text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_plan player_plans;
BEGIN
  v_plan := _plan_for_staff(p_plan_id);
  IF v_plan.status <> 'shared' THEN RAISE EXCEPTION 'Ce plan n''est pas en cours'; END IF;
  IF EXISTS (SELECT 1 FROM player_plan_objectives o WHERE o.plan_id = p_plan_id
             AND NOT EXISTS (SELECT 1 FROM player_objective_reviews r
                             WHERE r.objective_id = o.id AND r.moment = p_moment AND r.author_kind = 'staff')) THEN
    RAISE EXCEPTION 'Donne ton avis sur chaque axe avant de publier';
  END IF;
  UPDATE player_objective_reviews r SET published_at = now()
  FROM player_plan_objectives o
  WHERE o.id = r.objective_id AND o.plan_id = p_plan_id AND r.moment = p_moment AND r.published_at IS NULL;
END;
$$;

-- p_outcomes : { "1": "acquired", "2": "continued" }. NULL : clôture sans bilan (joueur parti).
CREATE OR REPLACE FUNCTION public.close_player_plan(p_plan_id uuid, p_outcomes jsonb DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_plan player_plans;
BEGIN
  v_plan := _plan_for_staff(p_plan_id);
  IF v_plan.status <> 'shared' THEN RAISE EXCEPTION 'Ce plan n''est pas en cours'; END IF;
  IF p_outcomes IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM player_plan_objectives o
               WHERE o.plan_id = p_plan_id AND p_outcomes->>(o.position::text) IS NULL) THEN
      RAISE EXCEPTION 'Choisis une décision pour chaque axe';
    END IF;
    UPDATE player_plan_objectives SET outcome = p_outcomes->>(position::text) WHERE plan_id = p_plan_id;
  END IF;
  UPDATE player_plans SET status = 'closed', closed_at = now(), updated_at = now() WHERE id = p_plan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_player_plan(p_player_id uuid, p_cycle_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT has_player_write_access(p_player_id) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT to_jsonb(pp) - 'created_by' || jsonb_build_object(
      'staff_note', COALESCE((SELECT note FROM player_plan_staff_notes WHERE plan_id = pp.id), ''),
      'objectives', (
        SELECT COALESCE(jsonb_agg(to_jsonb(o) - 'plan_id' || jsonb_build_object('reviews', (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'moment', r.moment, 'author_kind', r.author_kind, 'published_at', r.published_at,
            'level',   CASE WHEN r.author_kind = 'staff' OR s.id IS NOT NULL THEN r.level END,
            'comment', CASE WHEN r.author_kind = 'staff' OR s.id IS NOT NULL THEN r.comment END,
            'hidden',  r.author_kind = 'player' AND s.id IS NULL,
            'locked',  _review_locked(r.objective_id, r.moment)
          )), '[]'::jsonb)
          FROM player_objective_reviews r
          LEFT JOIN player_objective_reviews s
            ON s.objective_id = r.objective_id AND s.moment = r.moment AND s.author_kind = 'staff'
          WHERE r.objective_id = o.id
        )) ORDER BY o.position), '[]'::jsonb)
        FROM player_plan_objectives o WHERE o.plan_id = pp.id
      ))
    FROM player_plans pp WHERE pp.player_id = p_player_id AND pp.cycle_id = p_cycle_id
  );
END;
$$;

-- ── §5 Plan, côté joueur : identité prise dans auth.uid(), aucun p_player_id ──

-- Le plan partagé en cours, sinon le dernier terminé. Jamais un brouillon.
CREATE OR REPLACE FUNCTION public.get_my_development_plan()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'id', pp.id, 'status', pp.status, 'cycle_name', c.name,
    'starts_on', COALESCE(pp.starts_on, c.starts_on), 'ends_on', COALESCE(pp.ends_on, c.ends_on),
    'role_title', pp.role_title, 'with_ball', to_jsonb(pp.with_ball),
    'without_ball', to_jsonb(pp.without_ball), 'strengths', to_jsonb(pp.strengths),
    'shared_at', pp.shared_at, 'updated_at', pp.updated_at, 'acknowledged_at', pp.acknowledged_at,
    'midpoint_opened_at', pp.midpoint_opened_at, 'final_opened_at', pp.final_opened_at,
    'objectives', (
      SELECT COALESCE(jsonb_agg(to_jsonb(o) - 'plan_id' || jsonb_build_object('reviews', (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'moment', r.moment, 'author_kind', r.author_kind, 'published_at', r.published_at,
          'level', r.level, 'comment', r.comment, 'hidden', false,
          'locked', _review_locked(r.objective_id, r.moment))), '[]'::jsonb)
        FROM player_objective_reviews r
        WHERE r.objective_id = o.id AND (r.author_kind = 'player' OR r.published_at IS NOT NULL)
      )) ORDER BY o.position), '[]'::jsonb)
      FROM player_plan_objectives o WHERE o.plan_id = pp.id
    ))
  FROM player_plans pp
  JOIN players p ON p.id = pp.player_id
  JOIN development_cycles c ON c.id = pp.cycle_id
  WHERE auth.uid() IS NOT NULL AND p.user_id = auth.uid() AND pp.status IN ('shared', 'closed')
  ORDER BY (pp.status = 'shared') DESC, pp.shared_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.acknowledge_my_plan(p_plan_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE player_plans pp SET acknowledged_at = COALESCE(pp.acknowledged_at, now())
  FROM players p
  WHERE pp.id = p_plan_id AND p.id = pp.player_id AND p.user_id = auth.uid() AND pp.status = 'shared';
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan introuvable' USING ERRCODE = '42501'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_my_objective_review(
  p_objective_id uuid, p_moment text, p_level integer, p_comment text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM player_plan_objectives o
    JOIN player_plans pp ON pp.id = o.plan_id JOIN players p ON p.id = pp.player_id
    WHERE o.id = p_objective_id AND p.user_id = auth.uid() AND pp.status = 'shared'
  ) THEN
    RAISE EXCEPTION 'Axe introuvable' USING ERRCODE = '42501';
  END IF;
  PERFORM _save_objective_review(p_objective_id, p_moment, 'player', p_level, p_comment);
END;
$$;

-- ── §6 Notifications : trois fonctions existantes, deux types ajoutés ─────────
-- Corps repris de la base le 2026-12-27. Seules les lignes plan_* sont nouvelles.

CREATE OR REPLACE FUNCTION public.get_my_notification_counts()
RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'convocation',            COUNT(*) FILTER (WHERE type = 'convocation'),
    'questionnaire',          COUNT(*) FILTER (WHERE type = 'questionnaire'),
    'absence_report',         COUNT(*) FILTER (WHERE type = 'absence_report'),
    'injury',                 COUNT(*) FILTER (WHERE type = 'injury'),
    'feedback_comment',       COUNT(*) FILTER (WHERE type = 'feedback_comment'),
    'questionnaire_response', COUNT(*) FILTER (WHERE type = 'questionnaire_response'),
    'post_tag',               COUNT(*) FILTER (WHERE type = 'post_tag'),
    'post_comment',           COUNT(*) FILTER (WHERE type = 'post_comment'),
    'plan_shared',            COUNT(*) FILTER (WHERE type = 'plan_shared'),
    'plan_review_due',        COUNT(*) FILTER (WHERE type = 'plan_review_due'),
    'total',                  COUNT(*)
  )
  FROM public.notifications
  WHERE user_id = auth.uid() AND read_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.get_my_notification_preferences()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'absence_report',         _notif_enabled(auth.uid(), 'absence_report'),
    'injury',                 _notif_enabled(auth.uid(), 'injury'),
    'feedback_comment',       _notif_enabled(auth.uid(), 'feedback_comment'),
    'questionnaire_response', _notif_enabled(auth.uid(), 'questionnaire_response'),
    'pain_report',            _notif_enabled(auth.uid(), 'pain_report'),
    'plan_shared',            _notif_enabled(auth.uid(), 'plan_shared'),
    'plan_review_due',        _notif_enabled(auth.uid(), 'plan_review_due')
  );
$$;

CREATE OR REPLACE FUNCTION public.set_my_notification_preference(p_type text, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF p_type NOT IN ('absence_report','injury','feedback_comment','questionnaire_response','pain_report',
                    'plan_shared','plan_review_due') THEN
    RAISE EXCEPTION 'Type de notification inconnu: %', p_type;
  END IF;
  INSERT INTO notification_preferences (user_id, type, enabled, updated_at)
  VALUES (auth.uid(), p_type, p_enabled, NOW())
  ON CONFLICT (user_id, type)
  DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = NOW();
END;
$$;

-- ── §7 Droits, puis vérification ─────────────────────────────────────────────

DO $mig$
DECLARE
  r record;
  v_public text[] := ARRAY[
    'has_player_write_access', 'save_development_cycle', 'get_team_development_cycles', 'get_cycle_overview',
    'close_development_cycle', 'start_player_plan', 'save_player_plan', 'save_plan_staff_note',
    'share_player_plan', 'open_plan_review', 'submit_staff_objective_review', 'publish_plan_review',
    'close_player_plan', 'get_player_plan', 'get_my_development_plan', 'acknowledge_my_plan',
    'submit_my_objective_review', 'get_my_notification_counts', 'get_my_notification_preferences',
    'set_my_notification_preference'];
  v_internal text[] := ARRAY[
    '_plan_for_staff', '_player_in_cycle', '_notify_plan', '_assert_plan_complete',
    '_review_locked', '_save_objective_review'];
  v_bad text;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (v_public || v_internal)
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    IF r.proname = ANY (v_public) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
    END IF;
  END LOOP;

  SELECT string_agg(n, ', ') INTO v_bad FROM unnest(v_public || v_internal) n
  WHERE NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = n);
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Fonctions absentes : %', v_bad; END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_bad FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND ((p.proname = ANY (v_public || v_internal) AND has_function_privilege('anon', p.oid, 'EXECUTE'))
      OR (p.proname = ANY (v_internal) AND has_function_privilege('authenticated', p.oid, 'EXECUTE')));
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Fonctions trop ouvertes : %', v_bad; END IF;

  SELECT string_agg(c.relname, ', ') INTO v_bad FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relname IN ('development_cycles', 'development_cycle_teams', 'player_plans',
                      'player_plan_objectives', 'player_objective_reviews', 'player_plan_staff_notes')
    AND (NOT c.relrowsecurity
      OR has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
      OR has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
      OR EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = c.oid));
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Tables mal fermées : %', v_bad; END IF;
END
$mig$;
