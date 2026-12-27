-- Demande Robin :
--  1. La notif staff « X se déclare absent / en retard » doit porter le motif d'absence
--     ou la tranche de retard saisis par le joueur (20261001100000, 20261003100000).
--  2. L'heure de la séance dans les notifs s'affichait 'HH24h' (18h30 -> « 18h »).
--     Nouveau format 'HH24"h"MI' (18h30, 18h00). Même correctif pour _notify_on_convocation,
--     seule autre notif encore sur l'ancien format (les partages fil sont déjà corrigés
--     par 20260920100000).
--
-- Le trigger se déclenche sur le même UPDATE que celui de set_my_training_attendance, qui
-- écrit attendance + attendance_reason + attendance_late_delay ensemble : NEW porte donc
-- déjà le motif / la tranche. Un statut posé par le coach n'a ni motif ni tranche : le
-- message reste alors sans complément (comportement inchangé).
--
-- Base : _notify_on_absence de 20260827100000 (dédup SELECT DISTINCT conservée),
-- _notify_on_convocation de 20260823130000.

CREATE OR REPLACE FUNCTION _notify_on_absence()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_pid    TEXT;
  v_news   TEXT;
  v_olds   TEXT;
  v_pname  TEXT;
  v_tdate  TEXT;
  v_cuid   UUID;
  v_label  TEXT;
  v_type   TEXT;
  v_title  TEXT;
  v_body   TEXT;
  v_reason TEXT;
  v_delay  TEXT;
BEGIN
  FOR v_pid, v_news IN
    SELECT key, value FROM jsonb_each_text(COALESCE(NEW.attendance, '{}'::jsonb))
  LOOP
    v_olds := COALESCE(OLD.attendance->>v_pid, '');
    CONTINUE WHEN v_news NOT IN ('absent','late','injured') OR v_news = v_olds;

    IF v_news = 'injured' THEN
      v_type  := 'injury';
      v_label := 'blessé';
      v_title := 'Blessé';
    ELSE
      v_type  := 'absence_report';
      v_label := CASE v_news WHEN 'absent' THEN 'absent' ELSE 'en retard' END;
      v_title := CASE v_news WHEN 'absent' THEN 'Absent' ELSE 'En retard' END;
    END IF;

    SELECT first_name || ' ' || last_name INTO v_pname FROM players WHERE id = v_pid::UUID;
    v_tdate := TO_CHAR(NEW.date AT TIME ZONE 'Europe/Paris', 'DD/MM "à" HH24"h"MI');

    v_body := COALESCE(v_pname, 'Un joueur') || ' se déclare ' || v_label || ' pour la séance du ' || v_tdate;

    IF v_news = 'absent' THEN
      v_reason := NULLIF(TRIM(COALESCE(NEW.attendance_reason->>v_pid, '')), '');
      IF v_reason IS NOT NULL THEN
        v_body := v_body || ' · Motif : ' || CASE WHEN length(v_reason) > 140 THEN left(v_reason, 140) || '…' ELSE v_reason END;
      END IF;
    ELSIF v_news = 'late' THEN
      v_delay := CASE NEW.attendance_late_delay->>v_pid
                   WHEN '0-5'  THEN '0 à 5 min'
                   WHEN '5-15' THEN '5 à 15 min'
                   WHEN '15+'  THEN '15 min et +'
                   ELSE NULL
                 END;
      IF v_delay IS NOT NULL THEN
        v_title := v_title || ' (' || v_delay || ')';
        v_body  := v_body || ' · Retard : ' || v_delay;
      END IF;
    END IF;

    FOR v_cuid IN
      SELECT DISTINCT cm.user_id FROM club_members cm
      JOIN teams t ON t.club_id = cm.club_id
      WHERE t.id = NEW.team_id
        AND cm.role IN ('admin','coach')
        AND (cm.role = 'admin' OR cm.team_id = NEW.team_id)
    LOOP
      CONTINUE WHEN NOT _notif_enabled(v_cuid, v_type) OR NOT _notif_team_enabled(v_cuid, NEW.team_id);
      INSERT INTO public.notifications (user_id, type, title, body, data)
      VALUES (
        v_cuid, v_type,
        COALESCE(v_pname, 'Un joueur') || ' · ' || v_title,
        v_body,
        jsonb_build_object('type', v_type, 'training_id', NEW.id::text, 'player_id', v_pid)
      );
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION _notify_on_convocation()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_elem     JSONB;
  v_old      JSONB;
  v_pid      UUID;
  v_uid      UUID;
  v_tname    TEXT;
  v_date     TEXT;
  v_own_team BOOLEAN;
BEGIN
  v_old := CASE WHEN TG_OP = 'INSERT' THEN '[]'::jsonb
                ELSE COALESCE(OLD.convoked_players, '[]'::jsonb)
           END;

  IF COALESCE(NEW.convoked_players, '[]'::jsonb) = '[]'::jsonb THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_tname FROM teams WHERE id = NEW.team_id;
  v_date := TO_CHAR(NEW.date AT TIME ZONE 'Europe/Paris', 'DD/MM "à" HH24"h"MI');

  FOR v_elem IN
    SELECT * FROM jsonb_array_elements(COALESCE(NEW.convoked_players, '[]'::jsonb))
  LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_old) e WHERE e->>'id' = v_elem->>'id'
    );
    v_pid := (v_elem->>'id')::UUID;

    -- Déjà dans l'équipe de la séance : couvert par planning_published. Seule une
    -- convocation croisée (autre équipe du club) est une vraie nouvelle pour le joueur.
    SELECT EXISTS (
      SELECT 1 FROM player_teams pt WHERE pt.player_id = v_pid AND pt.team_id = NEW.team_id
      UNION
      SELECT 1 FROM players p WHERE p.id = v_pid AND p.team_id = NEW.team_id
    ) INTO v_own_team;
    CONTINUE WHEN v_own_team;

    SELECT user_id INTO v_uid FROM players WHERE id = v_pid;
    IF v_uid IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data)
      VALUES (
        v_uid, 'convocation',
        'Convocation',
        'Tu es convoqué pour ' || COALESCE(v_tname, 'l''entraînement') || ' le ' || v_date,
        jsonb_build_object('type','convocation','training_id',NEW.id::text,'team_name',v_tname)
      );
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

-- ── Vérification ────────────────────────────────────────────────────────────
DO $verify$
DECLARE
  v_src TEXT;
BEGIN
  SELECT pg_get_functiondef(oid) INTO v_src FROM pg_proc WHERE proname = '_notify_on_absence';
  IF v_src NOT ILIKE '%attendance_late_delay%' OR v_src NOT ILIKE '%attendance_reason%'
     OR v_src NOT ILIKE '%SELECT DISTINCT cm.user_id%' OR v_src NOT ILIKE '%HH24"h"MI%' THEN
    RAISE EXCEPTION '_notify_on_absence devrait lire motif/tranche, dédupliquer, et formater HH24"h"MI';
  END IF;

  SELECT pg_get_functiondef(oid) INTO v_src FROM pg_proc WHERE proname = '_notify_on_convocation';
  IF v_src NOT ILIKE '%HH24"h"MI%' THEN
    RAISE EXCEPTION '_notify_on_convocation devrait formater HH24"h"MI';
  END IF;
END;
$verify$;
