-- Tranche de retard obligatoire quand un joueur se déclare lui-même en retard, demandé
-- par Robin pour aider les coachs à s'organiser. Le coach qui note un joueur en retard
-- (écriture directe sur trainings.attendance) n'est pas concerné : seule la RPC
-- self-scopée set_my_training_attendance est la porte d'entrée de la déclaration joueur.
--
-- Stocké en JSONB map player_id -> tranche ('0-5' | '5-15' | '15+'), même forme que
-- attendance_reason (20261001100000).
ALTER TABLE public.trainings
  ADD COLUMN IF NOT EXISTS attendance_late_delay JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.trainings.attendance_late_delay IS
  'Tranche de retard (0-5, 5-15, 15+ minutes) saisie par le joueur quand il se déclare en retard lui-même (set_my_training_attendance). Absent de la map = pas de tranche (marqué par le coach, ou statut non-retard).';

-- Changement de signature (ajout de p_late_delay) : sans DROP, l'ancienne signature
-- (uuid, text, text) resterait appelable et permettrait de se déclarer en retard sans tranche.
DROP FUNCTION IF EXISTS public.set_my_training_attendance(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.set_my_training_attendance(
  p_training_id UUID,
  p_status TEXT,
  p_reason TEXT DEFAULT NULL,
  p_late_delay TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_player_id UUID;
  v_team_id UUID;
  v_in_team BOOLEAN;
  v_convoqued BOOLEAN;
  v_attendance JSONB;
  v_attendance_excused JSONB;
  v_attendance_reason JSONB;
  v_reason TEXT;
  v_late_delay TEXT;
  v_attendance_late_delay JSONB;
  v_training_date TIMESTAMPTZ;
  v_deadline TIMESTAMPTZ;
  v_absence_notice_minutes INT;
  v_late_notice_minutes INT;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('present', 'absent', 'late', 'injured') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_status');
  END IF;

  -- Motif obligatoire pour une absence auto-déclarée. Le coach ne passe jamais par
  -- cette RPC (il écrit directement trainings.attendance via updateTrainingAttendance),
  -- donc cette garde ne s'applique qu'à la déclaration du joueur lui-même.
  IF p_status = 'absent' THEN
    v_reason := NULLIF(TRIM(p_reason), '');
    IF v_reason IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'reason_required');
    END IF;
    v_reason := LEFT(v_reason, 300);
  END IF;

  -- Tranche de retard obligatoire pour un retard auto-déclaré (même logique que le motif).
  IF p_status = 'late' THEN
    IF p_late_delay IS NULL OR p_late_delay NOT IN ('0-5', '5-15', '15+') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'late_delay_required');
    END IF;
    v_late_delay := p_late_delay;
  END IF;

  SELECT id INTO v_player_id
  FROM players
  WHERE user_id = auth.uid()
  LIMIT 1;

  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'no_player');
  END IF;

  SELECT tr.team_id, tr.date INTO v_team_id, v_training_date
  FROM trainings tr
  WHERE tr.id = p_training_id;

  IF v_team_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'training_not_found');
  END IF;

  SELECT absence_notice_minutes, late_notice_minutes
  INTO v_absence_notice_minutes, v_late_notice_minutes
  FROM teams WHERE id = v_team_id;

  v_deadline := CASE WHEN p_status = 'absent'
                      THEN v_training_date - (COALESCE(v_absence_notice_minutes, 360) || ' minutes')::INTERVAL
                      ELSE v_training_date - (COALESCE(v_late_notice_minutes, 15) || ' minutes')::INTERVAL
                 END;
  IF NOW() > v_deadline THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_late');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM player_teams pt
    WHERE pt.player_id = v_player_id AND pt.team_id = v_team_id
  ) INTO v_in_team;
  IF NOT v_in_team THEN
    SELECT (SELECT p.team_id FROM players p WHERE p.id = v_player_id LIMIT 1) = v_team_id INTO v_in_team;
  END IF;
  IF NOT v_in_team THEN
    SELECT EXISTS (
      SELECT 1 FROM trainings tr2
      WHERE tr2.id = p_training_id
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(tr2.convoked_players, '[]'::jsonb)) AS elem
          WHERE elem->>'id' = v_player_id::text
        )
    ) INTO v_convoqued;
    IF NOT v_convoqued THEN
      RETURN jsonb_build_object('ok', false, 'error', 'not_in_team');
    END IF;
  END IF;

  SELECT COALESCE(tr.attendance, '{}'::jsonb),
         COALESCE(tr.attendance_excused, '{}'::jsonb),
         COALESCE(tr.attendance_reason, '{}'::jsonb),
         COALESCE(tr.attendance_late_delay, '{}'::jsonb)
  INTO v_attendance, v_attendance_excused, v_attendance_reason, v_attendance_late_delay
  FROM trainings tr
  WHERE tr.id = p_training_id;

  v_attendance := jsonb_set(v_attendance, ARRAY[v_player_id::text], to_jsonb(p_status::text), true);
  IF p_status IN ('absent', 'late') THEN
    v_attendance_excused := jsonb_set(v_attendance_excused, ARRAY[v_player_id::text], 'true'::jsonb, true);
  END IF;
  IF p_status = 'absent' THEN
    v_attendance_reason := jsonb_set(v_attendance_reason, ARRAY[v_player_id::text], to_jsonb(v_reason), true);
  ELSE
    v_attendance_reason := v_attendance_reason - v_player_id::text;
  END IF;
  IF p_status = 'late' THEN
    v_attendance_late_delay := jsonb_set(v_attendance_late_delay, ARRAY[v_player_id::text], to_jsonb(v_late_delay), true);
  ELSE
    v_attendance_late_delay := v_attendance_late_delay - v_player_id::text;
  END IF;

  UPDATE trainings
  SET attendance = v_attendance,
      attendance_excused = v_attendance_excused,
      attendance_reason = v_attendance_reason,
      attendance_late_delay = v_attendance_late_delay
  WHERE id = p_training_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Même raison que 20261001100000 : Supabase accorde EXECUTE à anon par défaut.
REVOKE ALL ON FUNCTION public.set_my_training_attendance(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_training_attendance(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- ── Vérification ────────────────────────────────────────────────────────────
DO $mig$
DECLARE
  v_old_exists BOOLEAN;
  v_new_oid OID;
  v_public_leak BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'set_my_training_attendance'
      AND pg_get_function_identity_arguments(p.oid) = 'p_training_id uuid, p_status text, p_reason text'
  ) INTO v_old_exists;

  IF v_old_exists THEN
    RAISE EXCEPTION 'set_my_training_attendance(uuid, text, text) existe encore : l''ancienne signature aurait dû être supprimée';
  END IF;

  SELECT p.oid INTO v_new_oid
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'set_my_training_attendance'
    AND pg_get_function_identity_arguments(p.oid) = 'p_training_id uuid, p_status text, p_reason text, p_late_delay text';

  IF v_new_oid IS NULL THEN
    RAISE EXCEPTION 'set_my_training_attendance(uuid, text, text, text) introuvable après la migration';
  END IF;

  SELECT (
    p.proacl IS NULL
    OR EXISTS (
      SELECT 1 FROM aclexplode(p.proacl) a
      LEFT JOIN pg_roles gr ON gr.oid = a.grantee
      WHERE a.privilege_type = 'EXECUTE'
        AND (a.grantee = 0 OR gr.rolname IN ('anon', 'public'))
    )
  ) INTO v_public_leak
  FROM pg_proc p WHERE p.oid = v_new_oid;

  IF v_public_leak THEN
    RAISE EXCEPTION 'set_my_training_attendance(uuid, text, text, text) reste exécutable par PUBLIC/anon';
  END IF;
END;
$mig$;
