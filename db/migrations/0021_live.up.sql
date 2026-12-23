-- Live sessions (FR-LIV): a class works on one exercise together, and the class screen shows
-- what the host chooses. Nothing a student writes is shown before that student shares it.

CREATE TABLE live_sessions (
  id uuid PRIMARY KEY,
  cohort_id uuid NOT NULL REFERENCES cohorts (id),
  module_id uuid NOT NULL REFERENCES modules (id),
  host_id uuid NOT NULL REFERENCES users (id),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  mode text NOT NULL DEFAULT 'learning' CHECK (mode IN ('learning', 'presentation')),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'live', 'ended', 'cancelled')),
  starts_at timestamptz NOT NULL,
  started_at timestamptz,
  ended_at timestamptz,
  screen text NOT NULL DEFAULT 'blank'
    CHECK (screen IN ('blank', 'spotlight', 'slides', 'summary')),
  spotlight_user_id uuid REFERENCES users (id),
  slides_id uuid REFERENCES teaching_resources (id),
  slide int NOT NULL DEFAULT 1 CHECK (slide BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((screen = 'spotlight') = (spotlight_user_id IS NOT NULL)),
  CHECK (screen <> 'slides' OR slides_id IS NOT NULL)
);
CREATE INDEX live_sessions_cohort_id_idx ON live_sessions (cohort_id, status, starts_at);
CREATE INDEX live_sessions_host_id_idx ON live_sessions (host_id);
CREATE INDEX live_sessions_module_id_idx ON live_sessions (module_id);
CREATE INDEX live_sessions_spotlight_user_id_idx ON live_sessions (spotlight_user_id);
CREATE INDEX live_sessions_slides_id_idx ON live_sessions (slides_id);
COMMENT ON COLUMN live_sessions.screen IS 'What the class screen shows now.';

CREATE TABLE live_session_resources (
  session_id uuid NOT NULL REFERENCES live_sessions (id),
  resource_id uuid NOT NULL REFERENCES teaching_resources (id),
  PRIMARY KEY (session_id, resource_id)
);
CREATE INDEX live_session_resources_resource_id_idx ON live_session_resources (resource_id);

CREATE TABLE live_participants (
  session_id uuid NOT NULL REFERENCES live_sessions (id),
  user_id uuid NOT NULL REFERENCES users (id),
  number int NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  share_consent_at timestamptz,
  sharing boolean NOT NULL DEFAULT false,
  show_name boolean NOT NULL DEFAULT false,
  PRIMARY KEY (session_id, user_id),
  UNIQUE (session_id, number),
  CHECK (NOT sharing OR (share_consent_at IS NOT NULL AND left_at IS NULL))
);
CREATE INDEX live_participants_user_id_idx ON live_participants (user_id);
COMMENT ON COLUMN live_participants.number IS 'The class screen says "Participant 7", not who it is.';
COMMENT ON COLUMN live_participants.show_name IS
  'The first name is shown only when the student chose that while starting to share.';

CREATE TABLE exercises (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES live_sessions (id),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  prompt text NOT NULL CHECK (length(prompt) <= 4000),
  resource_id uuid REFERENCES teaching_resources (id),
  word_target int CHECK (word_target BETWEEN 1 AND 100000),
  minutes int CHECK (minutes BETWEEN 1 AND 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  opened_at timestamptz,
  closed_at timestamptz,
  CHECK (closed_at IS NULL OR opened_at IS NOT NULL)
);
CREATE INDEX exercises_session_id_idx ON exercises (session_id);
CREATE INDEX exercises_resource_id_idx ON exercises (resource_id);
CREATE UNIQUE INDEX exercises_one_open_idx ON exercises (session_id)
  WHERE opened_at IS NOT NULL AND closed_at IS NULL;

CREATE TABLE exercise_responses (
  exercise_id uuid NOT NULL REFERENCES exercises (id),
  user_id uuid NOT NULL REFERENCES users (id),
  section_id uuid NOT NULL UNIQUE REFERENCES workbook_sections (id),
  done_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (exercise_id, user_id)
);
CREATE INDEX exercise_responses_user_id_idx ON exercise_responses (user_id);
COMMENT ON TABLE exercise_responses IS 'The answer itself is a section of the student''s workbook.';

CREATE TABLE projection_tokens (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES live_sessions (id),
  code_hash bytea UNIQUE,
  code_expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  token_hash bytea UNIQUE,
  opened_at timestamptz,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '12 hours',
  revoked_at timestamptz
);
CREATE INDEX projection_tokens_session_id_idx ON projection_tokens (session_id);
CREATE INDEX projection_tokens_created_by_idx ON projection_tokens (created_by);
COMMENT ON COLUMN projection_tokens.code_hash IS
  'A short code that somebody types once. The computer then holds a long secret instead.';

-- The last thing the class screen showed of a student's writing. PostgreSQL does not log this
-- table, it is empty after a restart, and backups leave it out.
CREATE UNLOGGED TABLE live_frames (
  session_id uuid PRIMARY KEY REFERENCES live_sessions (id),
  user_id uuid NOT NULL REFERENCES users (id),
  content_md text NOT NULL CHECK (octet_length(content_md) <= 65536),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER live_sessions_updated_at BEFORE UPDATE ON live_sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- For the functions and triggers below, which run as the owner of the tables.
CREATE POLICY live_sessions_inner ON live_sessions TO CURRENT_USER USING (true);
CREATE POLICY live_participants_inner ON live_participants TO CURRENT_USER USING (true);
CREATE POLICY exercises_inner ON exercises TO CURRENT_USER USING (true);
CREATE POLICY exercise_responses_inner ON exercise_responses FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY projection_tokens_inner ON projection_tokens TO CURRENT_USER USING (true);
CREATE POLICY live_frames_inner ON live_frames TO CURRENT_USER USING (true);

-- Whoever hosts it, the course leads of the cohort, and administrators.
CREATE FUNCTION app_runs_live(cohort uuid, host uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT app_has_role('admin') OR EXISTS (
    SELECT 1 FROM staff_cohorts sc
     WHERE sc.cohort_id = cohort AND sc.staff_id = app_user_id() AND app_has_role(sc.role)
       AND (host = app_user_id() OR sc.role = 'course_lead'))
$$;
CREATE FUNCTION app_runs_session(session uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM live_sessions s
                  WHERE s.id = session AND app_runs_live(s.cohort_id, s.host_id))
$$;
-- A student of the cohort who takes the course.
CREATE FUNCTION app_may_join(cohort uuid, module uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT app_has_role('student') AND EXISTS (
    SELECT 1 FROM enrollments e JOIN modules m ON m.course_version_id = e.course_version_id
     WHERE e.user_id = app_user_id() AND e.cohort_id = cohort AND m.id = module)
$$;
CREATE FUNCTION app_is_shown(session uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM live_sessions s
      JOIN live_participants p ON p.session_id = s.id AND p.user_id = s.spotlight_user_id
     WHERE s.id = session AND s.status = 'live' AND s.spotlight_user_id = app_user_id()
       AND p.sharing)
$$;

-- Joining again keeps the number.
CREATE FUNCTION join_live_session(session uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- One at a time, so that nobody gets the same number.
  PERFORM 1 FROM live_sessions s
    WHERE s.id = session AND s.status = 'live' AND app_may_join(s.cohort_id, s.module_id)
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO live_participants (session_id, user_id, number)
    SELECT session, app_user_id(), coalesce(max(number), 0) + 1
      FROM live_participants WHERE session_id = session
    ON CONFLICT (session_id, user_id) DO UPDATE SET left_at = NULL, seen_at = now();
  RETURN true;
END $$;

-- How far everybody is with an exercise.
CREATE FUNCTION live_progress(exercise uuid) RETURNS TABLE (user_id uuid, progress text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.user_id, CASE
      WHEN r.done_at IS NOT NULL THEN 'done'
      WHEN w.word_count > 0 THEN 'writing'
      ELSE 'not_started' END
    FROM exercises x
    JOIN live_participants p ON p.session_id = x.session_id
    LEFT JOIN exercise_responses r ON r.exercise_id = x.id AND r.user_id = p.user_id
    LEFT JOIN workbook_sections w ON w.id = r.section_id
   WHERE x.id = exercise AND (app_has_role('system') OR app_runs_session(x.session_id))
$$;

-- What the class screen may show of a student: what they write, and their first name only
-- when they chose that. Nothing once they stop sharing or leave the cohort.
CREATE FUNCTION live_spotlight(session uuid)
RETURNS TABLE (number int, first_name text, content_md text, updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.number,
         CASE WHEN p.show_name THEN split_part(btrim(u.full_name), ' ', 1) END,
         f.content_md, f.updated_at
    FROM live_sessions s
    JOIN live_participants p ON p.session_id = s.id AND p.user_id = s.spotlight_user_id
    JOIN users u ON u.id = p.user_id AND u.status = 'active' AND u.deleted_at IS NULL
    LEFT JOIN live_frames f ON f.session_id = s.id AND f.user_id = p.user_id
   WHERE s.id = session AND s.status = 'live' AND p.sharing AND app_has_role('system')
     AND EXISTS (SELECT 1 FROM enrollments e
                  WHERE e.user_id = p.user_id AND e.cohort_id = s.cohort_id)
$$;

CREATE FUNCTION live_sessions_keep_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status IN ('ended', 'cancelled') THEN
    RAISE EXCEPTION 'this session is over' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'scheduled' AND NEW.status IN ('live', 'cancelled'))
    OR (OLD.status = 'live' AND NEW.status = 'ended')) THEN
    RAISE EXCEPTION 'a session goes from scheduled to live to ended' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> 'live' THEN
    NEW.screen := 'blank';
    NEW.spotlight_user_id := NULL;
  END IF;
  IF NEW.spotlight_user_id IS DISTINCT FROM OLD.spotlight_user_id
     AND NEW.spotlight_user_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM live_participants p
                      WHERE p.session_id = NEW.id AND p.user_id = NEW.spotlight_user_id
                        AND p.sharing) THEN
    RAISE EXCEPTION 'only somebody who shares can be shown' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER live_sessions_keep_rules BEFORE UPDATE ON live_sessions
  FOR EACH ROW EXECUTE FUNCTION live_sessions_keep_rules();

CREATE FUNCTION live_sessions_clear() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status = 'ended' AND OLD.status = 'live' THEN
    UPDATE live_participants SET sharing = false WHERE session_id = NEW.id AND sharing;
    UPDATE projection_tokens SET revoked_at = now()
     WHERE session_id = NEW.id AND revoked_at IS NULL;
    UPDATE exercises SET closed_at = now()
     WHERE session_id = NEW.id AND opened_at IS NOT NULL AND closed_at IS NULL;
  END IF;
  -- After the students, who may be sending something at this moment.
  IF NEW.spotlight_user_id IS DISTINCT FROM OLD.spotlight_user_id THEN
    DELETE FROM live_frames WHERE session_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER live_sessions_clear AFTER UPDATE ON live_sessions
  FOR EACH ROW EXECUTE FUNCTION live_sessions_clear();

-- Stopping takes the writing off the class screen in the same step.
CREATE FUNCTION live_participants_stop() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE live_sessions SET spotlight_user_id = NULL, screen = 'blank'
   WHERE id = NEW.session_id AND spotlight_user_id = NEW.user_id AND status = 'live';
  RETURN NULL;
END $$;
CREATE TRIGGER live_participants_stop AFTER UPDATE ON live_participants
  FOR EACH ROW WHEN (OLD.sharing AND NOT NEW.sharing) EXECUTE FUNCTION live_participants_stop();

ALTER TABLE live_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE live_session_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_session_resources FORCE ROW LEVEL SECURITY;
ALTER TABLE live_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_participants FORCE ROW LEVEL SECURITY;
ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercises FORCE ROW LEVEL SECURITY;
ALTER TABLE exercise_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE projection_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE projection_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE live_frames ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_frames FORCE ROW LEVEL SECURITY;

CREATE POLICY live_sessions_staff_read ON live_sessions FOR SELECT
  USING (app_runs_live(cohort_id, host_id));
CREATE POLICY live_sessions_student_read ON live_sessions FOR SELECT
  USING (status <> 'cancelled' AND app_may_join(cohort_id, module_id));
CREATE POLICY live_sessions_insert ON live_sessions FOR INSERT
  WITH CHECK (host_id = app_user_id() AND status = 'scheduled' AND screen = 'blank'
    AND app_runs_live(cohort_id, host_id));
CREATE POLICY live_sessions_update ON live_sessions FOR UPDATE
  USING (app_runs_live(cohort_id, host_id));
-- The class screen, which nobody is signed in to.
CREATE POLICY live_sessions_system ON live_sessions FOR SELECT USING (app_has_role('system'));
CREATE POLICY live_session_resources_system ON live_session_resources FOR SELECT
  USING (app_has_role('system'));
CREATE POLICY exercises_system ON exercises FOR SELECT USING (app_has_role('system'));

CREATE POLICY live_session_resources_read ON live_session_resources FOR SELECT
  USING (EXISTS (SELECT 1 FROM live_sessions s WHERE s.id = live_session_resources.session_id));
CREATE POLICY live_session_resources_staff ON live_session_resources
  USING (app_runs_session(session_id));

CREATE POLICY live_participants_own ON live_participants FOR SELECT
  USING (user_id = app_user_id());
CREATE POLICY live_participants_staff ON live_participants FOR SELECT
  USING (app_runs_session(session_id));
CREATE POLICY live_participants_update ON live_participants FOR UPDATE
  USING (user_id = app_user_id() AND EXISTS (
    SELECT 1 FROM live_sessions s
     WHERE s.id = live_participants.session_id AND s.status = 'live'));

-- Students see an exercise once the host opens it.
CREATE POLICY exercises_read ON exercises FOR SELECT
  USING (opened_at IS NOT NULL
    AND EXISTS (SELECT 1 FROM live_sessions s WHERE s.id = exercises.session_id));
CREATE POLICY exercises_staff ON exercises USING (app_runs_session(session_id));

CREATE POLICY exercise_responses_own ON exercise_responses FOR SELECT
  USING (user_id = app_user_id());
CREATE POLICY exercise_responses_staff ON exercise_responses FOR SELECT
  USING (EXISTS (SELECT 1 FROM exercises x
                  WHERE x.id = exercise_responses.exercise_id AND app_runs_session(x.session_id)));
CREATE POLICY exercise_responses_insert ON exercise_responses FOR INSERT
  WITH CHECK (user_id = app_user_id()
    AND EXISTS (SELECT 1 FROM exercises x JOIN live_participants p ON p.session_id = x.session_id
                 WHERE x.id = exercise_responses.exercise_id AND p.user_id = app_user_id())
    AND EXISTS (SELECT 1 FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
                 WHERE s.id = exercise_responses.section_id AND w.owner_id = app_user_id()));
CREATE POLICY exercise_responses_update ON exercise_responses FOR UPDATE
  USING (user_id = app_user_id());

CREATE POLICY projection_tokens_staff ON projection_tokens
  USING (app_runs_session(session_id))
  WITH CHECK (app_runs_session(session_id));
CREATE POLICY projection_tokens_system ON projection_tokens USING (app_has_role('system'));

-- Whoever is shown replaces what the last one may have left.
CREATE POLICY live_frames_own ON live_frames
  USING (user_id = app_user_id() OR app_is_shown(session_id))
  WITH CHECK (user_id = app_user_id() AND app_is_shown(session_id));

GRANT SELECT, INSERT ON live_sessions TO studio_app;
GRANT UPDATE (title, mode, status, starts_at, started_at, ended_at, screen, spotlight_user_id,
              slides_id, slide) ON live_sessions TO studio_app;
GRANT SELECT, INSERT, DELETE ON live_session_resources TO studio_app;
GRANT SELECT ON live_participants TO studio_app;
GRANT UPDATE (seen_at, left_at, share_consent_at, sharing, show_name)
  ON live_participants TO studio_app;
GRANT SELECT, INSERT ON exercises TO studio_app;
GRANT UPDATE (opened_at, closed_at) ON exercises TO studio_app;
GRANT SELECT, INSERT ON exercise_responses TO studio_app;
GRANT UPDATE (done_at) ON exercise_responses TO studio_app;
GRANT SELECT, INSERT ON projection_tokens TO studio_app;
GRANT UPDATE (code_hash, token_hash, opened_at, revoked_at) ON projection_tokens TO studio_app;
GRANT SELECT, INSERT ON live_frames TO studio_app;
GRANT UPDATE (user_id, content_md, updated_at) ON live_frames TO studio_app;
REVOKE EXECUTE ON FUNCTION
  app_runs_live, app_runs_session, app_may_join, app_is_shown, join_live_session, live_progress,
  live_spotlight FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app_runs_live, app_runs_session, app_may_join, app_is_shown, join_live_session, live_progress,
  live_spotlight TO studio_app;
