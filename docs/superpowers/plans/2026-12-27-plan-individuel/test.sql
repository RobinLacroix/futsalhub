-- Scénarios du lot 1. Chaque écart lève une exception ; « TOUT EST VERT » = tout est passé.
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT lpad(n::text, 32, '0')::uuid $$;
CREATE FUNCTION pg_temp.act(n int) RETURNS void LANGUAGE sql AS
  $$ SELECT set_config('request.jwt.claim.sub', CASE WHEN n IS NULL THEN '' ELSE pg_temp.u(n)::text END, false) $$;
CREATE FUNCTION pg_temp.ok(c boolean, label text) RETURNS void LANGUAGE plpgsql AS
  $$ BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'ECHEC : %', label; END IF; RAISE NOTICE 'ok  %', label; END $$;
-- Vérifie qu'une commande échoue ET que c'est pour la bonne raison.
CREATE FUNCTION pg_temp.ko(cmd text, motif text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE cmd;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%' || motif || '%' THEN RAISE EXCEPTION 'ECHEC : % (autre erreur : %)', label, SQLERRM; END IF;
    RAISE NOTICE 'ok  %', label; RETURN;
  END;
  RAISE EXCEPTION 'ECHEC : % (aucune erreur)', label;
END $$;

-- 1 admin, 2 coach B, 3 viewer, 4 coach autre club, 11 joueur Sami (A+B), 12 joueur Nino (B), 5 coach A
INSERT INTO auth.users SELECT pg_temp.u(n) FROM unnest(ARRAY[1,2,3,4,5,11,12]) n;
INSERT INTO clubs VALUES (pg_temp.u(100), 'Club'), (pg_temp.u(200), 'Autre');
INSERT INTO teams VALUES (pg_temp.u(101), 'A', pg_temp.u(100)), (pg_temp.u(102), 'B', pg_temp.u(100)), (pg_temp.u(201), 'X', pg_temp.u(200));
INSERT INTO club_members (user_id, club_id, role, team_id) VALUES
  (pg_temp.u(1), pg_temp.u(100), 'admin', NULL), (pg_temp.u(2), pg_temp.u(100), 'coach', pg_temp.u(102)),
  (pg_temp.u(3), pg_temp.u(100), 'viewer', NULL), (pg_temp.u(4), pg_temp.u(200), 'coach', pg_temp.u(201)),
  (pg_temp.u(5), pg_temp.u(100), 'coach', pg_temp.u(101));
INSERT INTO players (id, first_name, last_name, team_id, club_id, user_id) VALUES
  (pg_temp.u(21), 'Sami', 'Un', pg_temp.u(101), pg_temp.u(100), pg_temp.u(11)),
  (pg_temp.u(22), 'Nino', 'Deux', pg_temp.u(102), pg_temp.u(100), pg_temp.u(12)),
  (pg_temp.u(23), 'Sans', 'Compte', pg_temp.u(102), pg_temp.u(100), NULL),
  (pg_temp.u(24), 'Seul', 'EnA', pg_temp.u(101), pg_temp.u(100), NULL);
INSERT INTO player_teams (player_id, team_id) VALUES (pg_temp.u(21), pg_temp.u(102));
CREATE TEMP TABLE ids (k text PRIMARY KEY, v uuid); GRANT ALL ON ids TO authenticated, anon;

SET ROLE authenticated;
-- ── Cycle
SELECT pg_temp.act(2);
SELECT pg_temp.ko($$SELECT save_development_cycle(NULL,'C1','2026-2027','2027-01-04','2027-01-25','2027-02-14',ARRAY[pg_temp.u(101),pg_temp.u(102)])$$, 'Accès refusé', 'un coach B ne crée pas un cycle sur A');
SELECT pg_temp.act(1);
SELECT pg_temp.ko($$SELECT save_development_cycle(NULL,'C1','2026-2027','2027-01-04','2027-03-25','2027-02-14',ARRAY[pg_temp.u(101)])$$, 'mi-parcours', 'dates incohérentes refusées');
SELECT pg_temp.ko($$SELECT save_development_cycle(NULL,'C1','2026-2027','2027-01-04',NULL,'2027-02-14',ARRAY[pg_temp.u(101)])$$, 'mi-parcours', 'date absente refusée');
INSERT INTO ids SELECT 'c1', save_development_cycle(NULL,'C1','2026-2027','2027-01-04','2027-01-25','2027-02-14',ARRAY[pg_temp.u(101),pg_temp.u(102)]);
SELECT pg_temp.ko($$SELECT save_development_cycle(NULL,'C2','2026-2027','2027-02-01','2027-02-20','2027-03-14',ARRAY[pg_temp.u(102)])$$, 'déjà un cycle', 'chevauchement refusé');
SELECT pg_temp.act(4);
SELECT pg_temp.ko($$SELECT get_cycle_overview((SELECT v FROM ids WHERE k='c1'))$$, 'introuvable', 'un autre club ne lit pas le cycle');
SELECT pg_temp.act(3);
SELECT pg_temp.ko($$SELECT get_cycle_overview((SELECT v FROM ids WHERE k='c1'))$$, 'introuvable', 'viewer ne lit pas le cycle');
SELECT pg_temp.act(2);
SELECT pg_temp.ok(jsonb_array_length(get_cycle_overview((SELECT v FROM ids WHERE k='c1'))) = 3, 'coach B voit ses 3 joueurs, pas celui de A seule');

-- ── Brouillon
INSERT INTO ids SELECT 'p1', start_player_plan((SELECT v FROM ids WHERE k='c1'), pg_temp.u(21), true);
SELECT pg_temp.act(5);
SELECT pg_temp.ok(start_player_plan((SELECT v FROM ids WHERE k='c1'), pg_temp.u(21), true) = (SELECT v FROM ids WHERE k='p1'), 'A et B partagent un seul plan');
SELECT pg_temp.act(2);
SELECT pg_temp.ko($$SELECT share_player_plan((SELECT v FROM ids WHERE k='p1'))$$, 'manque le rôle', 'plan vide non partageable');
SELECT pg_temp.ko($$SELECT save_player_plan((SELECT v FROM ids WHERE k='p1'), 1, '{"objectives":[{"title":"a"},{"title":"b"},{"title":"c"}]}')$$, 'Deux axes', '3e axe refusé');
SELECT pg_temp.ok(save_player_plan((SELECT v FROM ids WHERE k='p1'), 1, '{"role_title":"Ailier","with_ball":["Lever la tête"," "],"objectives":[{"title":"Jouer simple","criterion":""},{"title":"Repli","criterion":"Je reviens"}]}') = 2, 'brouillon incomplet enregistré');
SELECT pg_temp.ko($$SELECT save_player_plan((SELECT v FROM ids WHERE k='p1'), 1, '{}')$$, 'modifié ailleurs', 'conflit de version détecté');
SELECT pg_temp.ko($$SELECT share_player_plan((SELECT v FROM ids WHERE k='p1'))$$, 'critère observable', 'critère obligatoire au partage');
SELECT save_plan_staff_note((SELECT v FROM ids WHERE k='p1'), 'SECRET STAFF');
SELECT pg_temp.act(11);
SELECT pg_temp.ok(get_my_development_plan() IS NULL, 'brouillon invisible au joueur');
SELECT pg_temp.ko($$SELECT get_player_plan(pg_temp.u(21), (SELECT v FROM ids WHERE k='c1'))$$, 'refusé', 'joueur interdit sur la lecture staff');
SELECT pg_temp.ko($$SELECT * FROM player_plan_staff_notes$$, 'permission denied', 'table des notes fermée');
SELECT pg_temp.ko($$SELECT * FROM player_plans$$, 'permission denied', 'table des plans fermée');
SELECT pg_temp.ko($$SELECT _save_objective_review(NULL,'midpoint','staff',4,NULL)$$, 'permission denied', 'fonction interne fermée');

-- ── Partage
SELECT pg_temp.act(2);
SELECT save_player_plan((SELECT v FROM ids WHERE k='p1'), 2, '{"role_title":"Ailier","with_ball":["Lever la tête"],"objectives":[{"title":"Jouer simple","criterion":"2 touches sous pression"},{"title":"Repli","criterion":"Je reviens"}]}');
SELECT share_player_plan((SELECT v FROM ids WHERE k='p1')); SELECT share_player_plan((SELECT v FROM ids WHERE k='p1'));
SELECT pg_temp.act(12);
SELECT pg_temp.ok(get_my_development_plan() IS NULL, 'plan d''un autre joueur invisible');
SELECT pg_temp.ko($$SELECT acknowledge_my_plan((SELECT v FROM ids WHERE k='p1'))$$, 'introuvable', 'confirmation du plan d''autrui refusée');
SELECT pg_temp.act(11);
SELECT pg_temp.ok(get_my_development_plan()->>'role_title' = 'Ailier', 'le joueur lit son plan');
SELECT pg_temp.ok(get_my_development_plan()::text NOT LIKE '%SECRET%', 'la note staff n''est pas transmise');
SELECT pg_temp.ok((get_my_notification_counts()->>'plan_shared')::int = 1, 'une seule notification malgré le double appui');
SELECT acknowledge_my_plan((SELECT v FROM ids WHERE k='p1'));
SELECT pg_temp.act(2);
SELECT save_player_plan((SELECT v FROM ids WHERE k='p1'), 3, '{"role_title":"Ailier droit","objectives":[{"title":"Jouer simple","criterion":"2 touches sous pression"},{"title":"Repli","criterion":"Je reviens"}]}');
SELECT pg_temp.act(11);
SELECT pg_temp.ok(get_my_development_plan()->>'acknowledged_at' IS NOT NULL, 'changer le rôle ne redemande pas la lecture');
SELECT pg_temp.act(2);
SELECT save_player_plan((SELECT v FROM ids WHERE k='p1'), 4, '{"role_title":"Ailier droit","objectives":[{"title":"Jouer simple","criterion":"2 touches sous pression"},{"title":"Repli","criterion":"Je reviens derrière le ballon"}]}');
SELECT pg_temp.act(11);
SELECT pg_temp.ok(get_my_development_plan()->>'acknowledged_at' IS NULL, 'changer un axe redemande la lecture');

-- ── Point à mi-parcours
INSERT INTO ids SELECT 'o' || (o->>'position'), (o->>'id')::uuid FROM jsonb_array_elements(get_my_development_plan()->'objectives') o;
SELECT pg_temp.ko($$SELECT submit_my_objective_review((SELECT v FROM ids WHERE k='o1'),'midpoint',2)$$, 'pas ouvert', 'pas d''avis avant l''ouverture');
SELECT pg_temp.act(3);
SELECT pg_temp.ok(open_plan_review((SELECT v FROM ids WHERE k='c1'),'midpoint') = 0, 'viewer n''ouvre aucun point');
SELECT pg_temp.act(2);
SELECT pg_temp.ok(open_plan_review((SELECT v FROM ids WHERE k='c1'),'midpoint') = 1, 'point ouvert');
SELECT pg_temp.ok(open_plan_review((SELECT v FROM ids WHERE k='c1'),'midpoint') = 0, 'réouverture sans effet');
SELECT pg_temp.act(12);
SELECT pg_temp.ko($$SELECT submit_my_objective_review((SELECT v FROM ids WHERE k='o1'),'midpoint',4)$$, 'introuvable', 'avis sur l''axe d''autrui refusé');
SELECT pg_temp.act(11);
SELECT pg_temp.ko($$SELECT submit_my_objective_review((SELECT v FROM ids WHERE k='o1'),'midpoint',5)$$, 'check', 'niveau 5 refusé');
SELECT submit_my_objective_review((SELECT v FROM ids WHERE k='o1'),'midpoint',2,'AVIS JOUEUR');
SELECT submit_my_objective_review((SELECT v FROM ids WHERE k='o1'),'midpoint',3,'AVIS JOUEUR');
SELECT pg_temp.act(2);
SELECT pg_temp.ok(get_player_plan(pg_temp.u(21),(SELECT v FROM ids WHERE k='c1'))::text NOT LIKE '%AVIS JOUEUR%', 'avis joueur masqué avant celui du staff');
SELECT pg_temp.ok((SELECT o->'reviews'->0->>'hidden' = 'true' AND o->'reviews'->0->>'level' IS NULL FROM jsonb_array_elements(get_player_plan(pg_temp.u(21),(SELECT v FROM ids WHERE k='c1'))->'objectives') o LIMIT 1), 'le coach sait seulement que le joueur a répondu');
SELECT pg_temp.ok((SELECT r->'midpoint'->>'max_gap' IS NULL FROM jsonb_array_elements(get_cycle_overview((SELECT v FROM ids WHERE k='c1'))) r WHERE r->>'player_id' = pg_temp.u(21)::text), 'l''écart ne trahit pas l''avis masqué');
SELECT submit_staff_objective_review((SELECT v FROM ids WHERE k='o1'),'midpoint',1,'AVIS STAFF');
SELECT pg_temp.ok(get_player_plan(pg_temp.u(21),(SELECT v FROM ids WHERE k='c1'))::text LIKE '%AVIS JOUEUR%', 'avis joueur visible après celui du staff');
SELECT pg_temp.ok((get_player_plan(pg_temp.u(21),(SELECT v FROM ids WHERE k='c1'))->'objectives'->0->'reviews'->0->>'locked')::boolean, 'axe signalé comme figé à l''écran');
SELECT pg_temp.ko($$SELECT submit_staff_objective_review((SELECT v FROM ids WHERE k='o1'),'midpoint',3)$$, 'figés', 'le coach ne se corrige pas après avoir vu');
SELECT pg_temp.ko($$SELECT publish_plan_review((SELECT v FROM ids WHERE k='p1'),'midpoint')$$, 'chaque axe', 'publication incomplète refusée');
SELECT pg_temp.ko($$SELECT save_player_plan((SELECT v FROM ids WHERE k='p1'), 5, '{"role_title":"Ailier","objectives":[{"title":"Autre","criterion":"x"}]}')$$, 'déjà un avis', 'axe évalué figé');
SELECT pg_temp.act(11);
SELECT pg_temp.ok(get_my_development_plan()::text NOT LIKE '%AVIS STAFF%', 'avis staff masqué avant publication');
SELECT pg_temp.act(2);
SELECT submit_staff_objective_review((SELECT v FROM ids WHERE k='o2'),'midpoint',2);
SELECT publish_plan_review((SELECT v FROM ids WHERE k='p1'),'midpoint');
SELECT pg_temp.act(11);
SELECT pg_temp.ok(get_my_development_plan()::text LIKE '%AVIS STAFF%', 'avis staff visible après publication');
SELECT pg_temp.ko($$SELECT submit_my_objective_review((SELECT v FROM ids WHERE k='o2'),'midpoint',4)$$, 'figés', 'pas d''avis joueur après publication');

-- ── Bilan et report
SELECT pg_temp.act(2);
SELECT pg_temp.ko($$SELECT close_player_plan((SELECT v FROM ids WHERE k='p1'), '{"1":"acquired"}')$$, 'chaque axe', 'décision requise sur chaque axe');
SELECT pg_temp.act(1);
SELECT pg_temp.ko($$SELECT close_development_cycle((SELECT v FROM ids WHERE k='c1'))$$, 'encore en cours', 'cycle non clos avec un plan en cours');
SELECT close_player_plan((SELECT v FROM ids WHERE k='p1'), '{"1":"acquired","2":"continued"}');
SELECT close_development_cycle((SELECT v FROM ids WHERE k='c1'));
INSERT INTO ids SELECT 'c2', save_development_cycle(NULL,'C2','2026-2027','2027-02-15','2027-03-08','2027-03-28',ARRAY[pg_temp.u(101),pg_temp.u(102)]);
SELECT start_player_plan((SELECT v FROM ids WHERE k='c2'), pg_temp.u(21), true);
SELECT pg_temp.ok((SELECT p->>'role_title' = 'Ailier droit' AND jsonb_array_length(p->'objectives') = 1 AND p->'objectives'->0->>'title' = 'Repli' AND p->'objectives'->0->>'position' = '1' FROM get_player_plan(pg_temp.u(21),(SELECT v FROM ids WHERE k='c2')) p), 'le cycle suivant reprend le rôle et le seul axe à poursuivre');
SELECT pg_temp.act(11);
SELECT pg_temp.ok(get_my_development_plan()->>'status' = 'closed', 'le joueur garde son dernier plan terminé');

-- ── Préférence coupée, joueur sans compte
SELECT pg_temp.act(12); SELECT set_my_notification_preference('plan_shared', false);
SELECT pg_temp.act(1);
INSERT INTO ids SELECT 'p2', start_player_plan((SELECT v FROM ids WHERE k='c2'), pg_temp.u(22), true);
INSERT INTO ids SELECT 'p3', start_player_plan((SELECT v FROM ids WHERE k='c2'), pg_temp.u(23), true);
SELECT save_player_plan(v, 1, '{"role_title":"Fixe","objectives":[{"title":"t","criterion":"c"}]}') FROM ids WHERE k IN ('p2','p3');
SELECT share_player_plan(v) FROM ids WHERE k IN ('p2','p3');
SELECT pg_temp.act(12);
SELECT pg_temp.ok((get_my_notification_counts()->>'plan_shared')::int = 0 AND get_my_development_plan() IS NOT NULL, 'préférence coupée : plan lisible, pas d''alerte');
SELECT pg_temp.act(NULL);
SELECT pg_temp.ok(get_my_development_plan() IS NULL, 'sans identité : rien');
RESET ROLE; SET ROLE anon;
SELECT pg_temp.ko('SELECT get_my_development_plan()', 'permission denied', 'anon refusé');
SELECT pg_temp.ko('SELECT has_player_write_access(NULL)', 'permission denied', 'anon refusé sur la garde');
RESET ROLE;
