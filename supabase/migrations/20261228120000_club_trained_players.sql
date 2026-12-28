-- ============================================================
-- Formation du club : joueurs formés au club et objectif par équipe
-- Date : 2026-12-28
--
-- players.club_trained        : case cochée par le staff (« formé au club »).
-- teams.club_trained_target   : nombre minimum visé sur une feuille de match,
--                               NULL tant que l'équipe n'a pas d'objectif.
--
-- Aucune fonction ni policy ajoutée. Les écritures passent par les policies
-- UPDATE existantes de `players` et `teams` (has_team_write_access) : un joueur
-- ou un `viewer` ne peut modifier ni la case ni l'objectif. Le bloc final le
-- vérifie. Le code applicatif tolère l'absence des colonnes.
-- Rejouable sans effet de bord.
-- ============================================================

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS club_trained BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS club_trained_target SMALLINT;

ALTER TABLE public.teams DROP CONSTRAINT IF EXISTS teams_club_trained_target_check;
ALTER TABLE public.teams ADD CONSTRAINT teams_club_trained_target_check
  CHECK (club_trained_target BETWEEN 1 AND 20);

COMMENT ON COLUMN public.players.club_trained IS
  'Formé au club, coché par le staff. Repère conseillé : au moins 3 saisons au club avant 21 ans.';
COMMENT ON COLUMN public.teams.club_trained_target IS
  'Nombre minimum de joueurs formés au club visé sur une feuille de match. NULL = pas d''objectif.';

-- ── Vérification : échoue si un invariant n'est pas tenu ─────────────────────

DO $check$
DECLARE
  v_table TEXT;
BEGIN
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name, column_name) IN (('players', 'club_trained'), ('teams', 'club_trained_target'))) <> 2 THEN
    RAISE EXCEPTION 'Une colonne de suivi de la formation manque';
  END IF;

  FOREACH v_table IN ARRAY ARRAY['players', 'teams'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || v_table)::regclass) THEN
      RAISE EXCEPTION 'RLS désactivée sur %', v_table;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies
                   WHERE schemaname = 'public' AND tablename = v_table AND cmd = 'UPDATE') THEN
      RAISE EXCEPTION 'Aucune policy UPDATE sur %', v_table;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies
               WHERE schemaname = 'public' AND tablename = v_table AND cmd IN ('UPDATE', 'ALL')
                 AND permissive = 'PERMISSIVE'
                 AND coalesce(qual, '') NOT LIKE '%has_team_write_access%') THEN
      RAISE EXCEPTION 'Une policy d''écriture sur % n''est pas limitée au staff de l''équipe', v_table;
    END IF;
  END LOOP;
END
$check$;

-- PostgREST doit voir les nouvelles colonnes tout de suite.
NOTIFY pgrst, 'reload schema';
