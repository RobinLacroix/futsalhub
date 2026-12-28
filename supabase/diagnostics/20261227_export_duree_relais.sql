-- EXPORT, lecture seule (ce n'est PAS une migration).
-- Tous les matchs qui ont des actions saisies, avec effectif et actions,
-- dans UNE cellule JSON (évite la limite de lignes du SQL Editor).
-- SQL Editor > Run > Export > Download CSV.
-- Puis : python3 livrables/futsal/2026-12/duree-relais/analyse_relais.py <fichier.csv>
SELECT json_build_object(
  'matches', (
    SELECT json_agg(json_build_object(
      'id', m.id, 'title', m.title, 'date', m.date, 'competition', m.competition,
      'season', m.season, 'team', t.name,
      'score_team', m.score_team, 'score_opponent', m.score_opponent) ORDER BY m.date)
    FROM matches m LEFT JOIN teams t ON t.id = m.team_id
    WHERE EXISTS (SELECT 1 FROM match_events e WHERE e.match_id = m.id)),
  'players', (
    SELECT json_agg(json_build_object(
      'id', p.id, 'name', p.first_name || ' ' || p.last_name, 'position', p.position))
    FROM players p),
  'events', (
    SELECT json_agg(json_build_object(
      'match_id', e.match_id, 'event_type', e.event_type, 'half', e.half,
      'match_time_seconds', e.match_time_seconds, 'player_id', e.player_id,
      'players_on_field', e.players_on_field, 'created_at', e.created_at))
    FROM match_events e)
) AS export;
