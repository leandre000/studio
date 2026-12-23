-- Slides, handouts and data that staff give to a module (FR-EVD-012, TDB 4.4).
-- Live sessions and staff lessons get their own column when they are built.
CREATE TABLE teaching_resources (
  id uuid PRIMARY KEY,
  uploader_id uuid NOT NULL REFERENCES users (id),
  module_id uuid NOT NULL REFERENCES modules (id),
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('slides', 'handout', 'dataset', 'other')),
  file_name text NOT NULL,
  file_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 52428800),
  storage_key text NOT NULL,
  sha256 bytea,
  state text NOT NULL DEFAULT 'uploading'
    CHECK (state IN ('uploading', 'checking', 'rejected', 'ready')),
  rejected_reason text,
  scanned_at timestamptz,
  check_attempts int NOT NULL DEFAULT 0,
  next_check_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK ((state = 'ready') = (sha256 IS NOT NULL))
);
COMMENT ON COLUMN teaching_resources.scanned_at IS
  'Empty when there was no malware scanner, which is only allowed with test data.';
CREATE INDEX teaching_resources_module_id_idx ON teaching_resources (module_id);
CREATE INDEX teaching_resources_uploader_id_idx ON teaching_resources (uploader_id);
CREATE INDEX teaching_resources_next_check_at_idx ON teaching_resources (next_check_at)
  WHERE state = 'checking';

CREATE TRIGGER teaching_resources_updated_at BEFORE UPDATE ON teaching_resources
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- People say that an upload is done, and take files away. Only the check decides the rest.
CREATE FUNCTION teaching_resources_keep_decisions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT app_has_role('system') AND (
       NEW.size_bytes <> OLD.size_bytes
    OR NEW.file_type <> OLD.file_type
    OR NEW.storage_key <> OLD.storage_key
    OR NEW.sha256 IS DISTINCT FROM OLD.sha256
    OR NEW.scanned_at IS DISTINCT FROM OLD.scanned_at
    OR NEW.rejected_reason IS DISTINCT FROM OLD.rejected_reason
    OR (NEW.state <> OLD.state AND NOT (OLD.state = 'uploading' AND NEW.state = 'checking'))) THEN
    RAISE EXCEPTION 'only the check decides about a file' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER teaching_resources_keep_decisions BEFORE UPDATE ON teaching_resources
  FOR EACH ROW EXECUTE FUNCTION teaching_resources_keep_decisions();

ALTER TABLE teaching_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE teaching_resources FORCE ROW LEVEL SECURITY;

CREATE POLICY teaching_resources_student_read ON teaching_resources FOR SELECT
  USING (state = 'ready' AND deleted_at IS NULL AND EXISTS (
    SELECT 1 FROM modules m JOIN enrollments e ON e.course_version_id = m.course_version_id
     WHERE m.id = teaching_resources.module_id AND e.user_id = app_user_id()));
CREATE POLICY teaching_resources_staff_read ON teaching_resources FOR SELECT
  USING (state = 'ready' AND deleted_at IS NULL
    AND (app_has_role('reviewer') OR app_has_role('course_lead')));
CREATE POLICY teaching_resources_uploader_read ON teaching_resources FOR SELECT
  USING (uploader_id = app_user_id());
CREATE POLICY teaching_resources_staff_insert ON teaching_resources FOR INSERT
  WITH CHECK (uploader_id = app_user_id() AND state = 'uploading' AND scanned_at IS NULL
    AND (app_has_role('reviewer') OR app_has_role('course_lead') OR app_has_role('admin'))
    AND EXISTS (SELECT 1 FROM modules m WHERE m.id = teaching_resources.module_id));
CREATE POLICY teaching_resources_uploader_update ON teaching_resources FOR UPDATE
  USING (uploader_id = app_user_id()
    AND (app_has_role('reviewer') OR app_has_role('course_lead') OR app_has_role('admin')));
CREATE POLICY teaching_resources_admin_read ON teaching_resources FOR SELECT
  USING (app_has_role('admin'));
CREATE POLICY teaching_resources_admin_update ON teaching_resources FOR UPDATE
  USING (app_has_role('admin'));
-- The job that checks files.
CREATE POLICY teaching_resources_system ON teaching_resources USING (app_has_role('system'));

GRANT SELECT, INSERT ON teaching_resources TO studio_app;
GRANT UPDATE (state, size_bytes, file_type, rejected_reason, sha256, scanned_at, storage_key,
              check_attempts, next_check_at, deleted_at)
  ON teaching_resources TO studio_app;
