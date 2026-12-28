-- Accord du joueur pour ses données de santé (RGPD art. 9.2.a).
--
-- La politique de confidentialité dit que les douleurs sont traitées avec l'accord
-- explicite du joueur. Aucun écran ne le demandait. Cette migration garde la trace :
-- qui, quand, sur quelle version du texte.
--
-- À APPLIQUER AVANT de mettre en ligne le site et l'app qui envoient p_health_consent.
--
-- Les versions déjà installées n'envoient pas p_health_consent (NULL) : elles restent
-- acceptées, sinon des douleurs seraient perdues. Un refus explicite (FALSE) est rejeté.

-- ── 1. Table ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.player_health_consents (
  player_id    UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  given_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  given_by     UUID,                     -- compte connecté ; NULL via le lien public
  given_via    TEXT NOT NULL CHECK (given_via IN ('compte', 'lien')),
  text_version TEXT NOT NULL
);

COMMENT ON TABLE public.player_health_consents IS
  'Accord du joueur pour la conservation de ses déclarations de douleur. Écrit uniquement par report_my_pain et report_pain_by_token.';

-- Aucune policy : la table ne se lit et ne s'écrit que par les fonctions ci-dessous.
ALTER TABLE public.player_health_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_health_consents FROM PUBLIC, anon, authenticated;

-- ── 2. Enregistrement (interne) ──────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public._record_health_consent(p_player_id UUID, p_via TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  -- Le premier accord fait foi : sa date n'est jamais écrasée.
  INSERT INTO player_health_consents (player_id, given_by, given_via, text_version)
  VALUES (p_player_id, auth.uid(), p_via, '2026-12')
  ON CONFLICT (player_id) DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public._record_health_consent(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ── 3. L'accord est-il déjà donné ? ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_my_health_consent()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM player_health_consents c
    JOIN players p ON p.id = c.player_id
    WHERE p.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_health_consent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_health_consent() TO authenticated, service_role;

-- ── 4. Déclarations : corps identiques à la production, plus l'accord ────────
--
-- Un paramètre ajouté crée une seconde fonction au lieu de remplacer la première :
-- on supprime donc l'ancienne signature, sinon l'appel devient ambigu.

DROP FUNCTION IF EXISTS public.report_my_pain(JSONB, TEXT, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.report_my_pain(
  p_zones          JSONB,
  p_note           TEXT DEFAULT NULL,
  p_onset          TEXT DEFAULT NULL,
  p_training_id    UUID DEFAULT NULL,
  p_health_consent BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_player_id UUID;
  v_source    TEXT;
  v_result    JSONB;
BEGIN
  SELECT id INTO v_player_id FROM players WHERE user_id = auth.uid() LIMIT 1;
  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_player');
  END IF;
  IF p_health_consent IS FALSE THEN
    RETURN jsonb_build_object('success', false, 'error', 'consent_required');
  END IF;

  v_source := CASE WHEN p_training_id IS NULL THEN 'spontane' ELSE 'questionnaire' END;
  v_result := _insert_pain_reports(v_player_id, p_zones, v_source, p_note, p_onset, p_training_id, NULL);

  IF p_health_consent AND (v_result->>'success')::BOOLEAN THEN
    PERFORM _record_health_consent(v_player_id, 'compte');
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.report_my_pain(JSONB, TEXT, TEXT, UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_my_pain(JSONB, TEXT, TEXT, UUID, BOOLEAN) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.report_pain_by_token(TEXT, JSONB, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.report_pain_by_token(
  p_token          TEXT,
  p_zones          JSONB,
  p_note           TEXT DEFAULT NULL,
  p_onset          TEXT DEFAULT NULL,
  p_health_consent BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_player_id   UUID;
  v_training_id UUID;
  v_match_id    UUID;
  v_expires_at  TIMESTAMPTZ;
  v_groups      INTEGER;
  v_result      JSONB;
BEGIN
  SELECT tft.player_id, tft.training_id, tft.match_id, tft.expires_at
    INTO v_player_id, v_training_id, v_match_id, v_expires_at
  FROM training_feedback_tokens tft
  WHERE tft.token = p_token;

  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_token');
  END IF;
  IF v_expires_at < NOW() THEN
    RETURN jsonb_build_object('success', false, 'error', 'expired');
  END IF;
  IF p_health_consent IS FALSE THEN
    RETURN jsonb_build_object('success', false, 'error', 'consent_required');
  END IF;

  SELECT COUNT(DISTINCT report_group) INTO v_groups
  FROM public.pain_reports
  WHERE player_id = v_player_id
    AND (
      (v_training_id IS NOT NULL AND training_id = v_training_id)
      OR (v_match_id IS NOT NULL AND match_id = v_match_id)
    );

  IF v_groups >= 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'rate_limited');
  END IF;

  v_result := _insert_pain_reports(v_player_id, p_zones, 'questionnaire', p_note, p_onset, v_training_id, v_match_id);

  IF p_health_consent AND (v_result->>'success')::BOOLEAN THEN
    PERFORM _record_health_consent(v_player_id, CASE WHEN auth.uid() IS NULL THEN 'lien' ELSE 'compte' END);
  END IF;
  RETURN v_result;
END;
$$;

-- Ouverte à anon volontairement : protégée par le token (cf. CLAUDE.md, surface anon assumée).
REVOKE ALL ON FUNCTION public.report_pain_by_token(TEXT, JSONB, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_pain_by_token(TEXT, JSONB, TEXT, TEXT, BOOLEAN) TO anon, authenticated, service_role;

-- ── 5. Vérification : échoue si un invariant n'est pas tenu ──────────────────

DO $check$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'report_my_pain') <> 1
     OR (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'report_pain_by_token') <> 1 THEN
    RAISE EXCEPTION 'Deux versions d''une fonction de déclaration coexistent';
  END IF;
  IF has_function_privilege('anon', 'public.report_my_pain(jsonb,text,text,uuid,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.get_my_health_consent()', 'EXECUTE')
     OR has_function_privilege('anon', 'public._record_health_consent(uuid,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._record_health_consent(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Une fonction d''accord santé est trop ouverte';
  END IF;
  IF NOT has_function_privilege('anon', 'public.report_pain_by_token(text,jsonb,text,text,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Le lien public ne peut plus déclarer de douleur';
  END IF;
  IF has_table_privilege('anon', 'public.player_health_consents', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('authenticated', 'public.player_health_consents', 'SELECT,INSERT,UPDATE,DELETE')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.player_health_consents'::regclass) THEN
    RAISE EXCEPTION 'player_health_consents est accessible directement';
  END IF;
END
$check$;

-- PostgREST doit voir les nouvelles signatures tout de suite.
NOTIFY pgrst, 'reload schema';
