-- Base jetable uniquement. Reproduit le strict nécessaire de Supabase et du schéma FutsalHub.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
-- Comme Supabase : tout nouvel objet est ouvert par défaut. La migration doit refermer.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

CREATE TABLE clubs (id uuid PRIMARY KEY, name text);
CREATE TABLE teams (id uuid PRIMARY KEY, name text, club_id uuid REFERENCES clubs(id));
CREATE TABLE players (id uuid PRIMARY KEY, first_name text, last_name text, number int, position text,
  status text NOT NULL DEFAULT 'Actif', team_id uuid, club_id uuid, user_id uuid);
CREATE TABLE player_teams (id serial PRIMARY KEY, player_id uuid, team_id uuid);
CREATE TABLE club_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, club_id uuid, role text, team_id uuid);
CREATE TABLE notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, type text NOT NULL,
  title text NOT NULL, body text NOT NULL, data jsonb NOT NULL DEFAULT '{}', read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE notification_preferences (user_id uuid, type text, enabled boolean NOT NULL, updated_at timestamptz NOT NULL, PRIMARY KEY (user_id, type));

CREATE FUNCTION _notif_enabled(p_user_id uuid, p_type text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
  $$ SELECT COALESCE((SELECT enabled FROM notification_preferences WHERE user_id = p_user_id AND type = p_type), TRUE) $$;
CREATE FUNCTION has_team_write_access(p_team_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_club_id uuid;
BEGIN
  SELECT club_id INTO v_club_id FROM teams WHERE id = p_team_id;
  IF v_club_id IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (SELECT 1 FROM club_members cm WHERE cm.user_id = auth.uid() AND cm.club_id = v_club_id
    AND (cm.role = 'admin' OR (cm.role = 'coach' AND cm.team_id = p_team_id)));
END $$;
