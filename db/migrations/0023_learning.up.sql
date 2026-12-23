-- The staff Learning Space (FR-SLS, TDB 2.3 G). Lessons and their checks are one document in each
-- version of a track, because they are written, published and read together. The IDs inside it
-- stay the same from version to version, so that what somebody finished stays finished.

CREATE TABLE learning_tracks (
  id uuid PRIMARY KEY,
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX learning_tracks_created_by_idx ON learning_tracks (created_by);
COMMENT ON COLUMN learning_tracks.created_by IS
  'The course lead who may change it. Administrators may change all. Empty for a starter track.';

CREATE TABLE learning_versions (
  id uuid PRIMARY KEY,
  track_id uuid NOT NULL REFERENCES learning_tracks (id),
  version_no int NOT NULL CHECK (version_no > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retired')),
  mandatory boolean NOT NULL DEFAULT false,
  content jsonb NOT NULL,
  revision int NOT NULL DEFAULT 0,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (track_id, version_no),
  CHECK ((status = 'draft') = (published_at IS NULL))
);
CREATE UNIQUE INDEX learning_versions_one_draft_idx ON learning_versions (track_id)
  WHERE status = 'draft';
CREATE UNIQUE INDEX learning_versions_one_published_idx ON learning_versions (track_id)
  WHERE status = 'published';
CREATE TRIGGER learning_versions_updated_at BEFORE UPDATE ON learning_versions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE lesson_progress (
  user_id uuid NOT NULL REFERENCES users (id),
  track_id uuid NOT NULL REFERENCES learning_tracks (id),
  lesson_id uuid NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);
CREATE INDEX lesson_progress_track_id_idx ON lesson_progress (track_id);
CREATE TABLE quiz_attempts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  track_id uuid NOT NULL REFERENCES learning_tracks (id),
  question_id uuid NOT NULL,
  chosen int NOT NULL CHECK (chosen >= 0),
  correct boolean NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quiz_attempts_user_id_idx ON quiz_attempts (user_id, question_id, at);
CREATE INDEX quiz_attempts_track_id_idx ON quiz_attempts (track_id);
COMMENT ON TABLE quiz_attempts IS
  'Only for the person who answered. Never part of any report about staff (FR-SLS-007).';

-- A file belongs to a module of a course, or to a track for staff.
ALTER TABLE teaching_resources
  ALTER COLUMN module_id DROP NOT NULL,
  ADD COLUMN track_id uuid REFERENCES learning_tracks (id),
  ADD CONSTRAINT teaching_resources_one_place CHECK (num_nonnulls(module_id, track_id) = 1);
CREATE INDEX teaching_resources_track_id_idx ON teaching_resources (track_id);

ALTER TABLE learning_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_tracks FORCE ROW LEVEL SECURITY;
ALTER TABLE learning_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_progress FORCE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts FORCE ROW LEVEL SECURITY;

CREATE POLICY learning_tracks_inner ON learning_tracks TO CURRENT_USER USING (true);
CREATE POLICY learning_versions_inner ON learning_versions TO CURRENT_USER USING (true);
CREATE POLICY lesson_progress_inner ON lesson_progress FOR SELECT TO CURRENT_USER USING (true);

CREATE FUNCTION app_is_staff() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app_has_role('reviewer') OR app_has_role('course_lead') OR app_has_role('admin')
$$;
CREATE FUNCTION app_edits_track(track uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT app_has_role('admin') OR (app_has_role('course_lead') AND EXISTS (
    SELECT 1 FROM learning_tracks WHERE id = track AND created_by = app_user_id()))
$$;

CREATE POLICY learning_tracks_staff_read ON learning_tracks FOR SELECT USING (app_is_staff());
CREATE POLICY learning_tracks_author_insert ON learning_tracks FOR INSERT
  WITH CHECK (created_by = app_user_id() AND (app_has_role('course_lead') OR app_has_role('admin')));
CREATE POLICY learning_tracks_author_delete ON learning_tracks FOR DELETE
  USING (app_edits_track(id));
CREATE POLICY learning_versions_staff_read ON learning_versions FOR SELECT
  USING (app_is_staff() AND (status = 'published' OR app_edits_track(track_id)));
CREATE POLICY learning_versions_author ON learning_versions
  USING (app_edits_track(track_id));
CREATE POLICY lesson_progress_owner ON lesson_progress USING (user_id = app_user_id())
  WITH CHECK (user_id = app_user_id() AND app_is_staff());
CREATE POLICY quiz_attempts_owner ON quiz_attempts USING (user_id = app_user_id())
  WITH CHECK (user_id = app_user_id() AND app_is_staff());

DROP POLICY teaching_resources_staff_insert ON teaching_resources;
CREATE POLICY teaching_resources_staff_insert ON teaching_resources FOR INSERT
  WITH CHECK (uploader_id = app_user_id() AND state = 'uploading' AND scanned_at IS NULL
    AND app_is_staff()
    AND (app_edits_track(track_id)
         OR EXISTS (SELECT 1 FROM modules m WHERE m.id = teaching_resources.module_id)));

-- What staff have read never changes under them. Without a person, this is a seed or a migration.
CREATE FUNCTION learning_versions_keep() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_user_id() IS NULL OR OLD.status = 'draft' THEN
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'published' AND NEW.status = 'retired'
     AND NEW.track_id = OLD.track_id AND NEW.version_no = OLD.version_no
     AND NEW.mandatory = OLD.mandatory AND NEW.content = OLD.content THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'only a draft can be changed' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER learning_versions_keep BEFORE UPDATE OR DELETE ON learning_versions
  FOR EACH ROW EXECUTE FUNCTION learning_versions_keep();

-- Done or not, for tracks that everybody has to finish, and nothing else about how staff learn
-- (FR-SLS-003). Course leads see the staff of their cohorts, and administrators everybody.
CREATE FUNCTION mandatory_completion()
RETURNS TABLE (user_id uuid, full_name text, track_id uuid, done boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.full_name, v.track_id,
         NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(v.content -> 'lessons') lesson
            WHERE NOT EXISTS (SELECT 1 FROM lesson_progress p
                               WHERE p.user_id = u.id AND p.lesson_id = (lesson ->> 'id')::uuid))
    FROM users u
    CROSS JOIN learning_versions v
   WHERE v.status = 'published' AND v.mandatory
     AND u.deleted_at IS NULL AND u.status <> 'deactivated'
     AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id
                    AND r.role IN ('reviewer', 'course_lead', 'admin'))
     AND (app_has_role('admin') OR (app_has_role('course_lead') AND (
       u.id = app_user_id() OR EXISTS (
         SELECT 1 FROM staff_cohorts mine JOIN staff_cohorts theirs USING (cohort_id)
          WHERE mine.staff_id = app_user_id() AND mine.role = 'course_lead'
            AND theirs.staff_id = u.id))))
$$;

GRANT SELECT, INSERT, DELETE ON learning_tracks TO studio_app;
GRANT SELECT, INSERT ON lesson_progress, quiz_attempts TO studio_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON learning_versions TO studio_app;
