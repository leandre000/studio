CREATE TABLE artifacts (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users (id),
  enrollment_id uuid NOT NULL REFERENCES enrollments (id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'uploading'
    CHECK (status IN ('uploading', 'quarantined', 'draft', 'under_review', 'peer_reviewed',
                      'revision_needed', 'verified')),
  current_version int NOT NULL DEFAULT 1,
  verified_version int,
  peer_review_enabled boolean NOT NULL DEFAULT false,
  ai_processing_allowed boolean NOT NULL DEFAULT false,
  captured_on date,
  keep_location boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (deleted_at IS NULL OR verified_version IS NULL)
);
CREATE INDEX artifacts_owner_id_status_idx ON artifacts (owner_id, status);
CREATE INDEX artifacts_enrollment_id_status_idx ON artifacts (enrollment_id, status);
COMMENT ON COLUMN artifacts.verified_version IS
  'The last version that was verified. It stays valid while a newer one is reviewed.';
COMMENT ON COLUMN artifacts.keep_location IS
  'Off unless the student chose to keep where a photo was taken (NFR-CMP-004).';

CREATE TABLE artifact_versions (
  id uuid PRIMARY KEY,
  artifact_id uuid NOT NULL REFERENCES artifacts (id),
  version_no int NOT NULL CHECK (version_no > 0),
  file_name text NOT NULL,
  file_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  storage_key text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'uploading'
    CHECK (state IN ('uploading', 'checking', 'rejected', 'ready')),
  rejected_reason text,
  sha256 bytea,
  scanned_at timestamptz,
  preview jsonb,
  geo jsonb,
  check_attempts int NOT NULL DEFAULT 0,
  next_check_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (artifact_id, version_no),
  CHECK (state <> 'ready' OR sha256 IS NOT NULL)
);
CREATE INDEX artifact_versions_due_idx ON artifact_versions (next_check_at)
  WHERE state = 'checking';
COMMENT ON COLUMN artifact_versions.file_name IS
  'What the student called it. For display only: files are stored under storage_key.';
COMMENT ON COLUMN artifact_versions.scanned_at IS
  'When the malware scanner passed it. Empty where there is no scanner, so test data only.';
COMMENT ON COLUMN artifact_versions.preview IS
  'The first rows of a table, or the size of a picture, made by the check.';

CREATE TABLE evidence_links (
  artifact_id uuid NOT NULL REFERENCES artifacts (id),
  outcome_id uuid NOT NULL REFERENCES outcomes (id),
  PRIMARY KEY (artifact_id, outcome_id)
);
CREATE INDEX evidence_links_outcome_id_idx ON evidence_links (outcome_id);

CREATE TRIGGER artifacts_updated_at BEFORE UPDATE ON artifacts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER artifact_versions_updated_at BEFORE UPDATE ON artifact_versions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Policies cannot compare a row with what it was, so this does. Students describe their own
-- evidence and submit it. The check of the file and the staff decide everything else.
CREATE FUNCTION artifacts_keep_decisions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_id <> OLD.owner_id OR NEW.enrollment_id <> OLD.enrollment_id THEN
    RAISE EXCEPTION 'evidence cannot move to someone else' USING ERRCODE = '42501';
  END IF;
  IF NEW.owner_id = app_user_id() AND (
       NEW.verified_version IS DISTINCT FROM OLD.verified_version
    OR NEW.current_version <> OLD.current_version
    OR NEW.peer_review_enabled <> OLD.peer_review_enabled
    OR (OLD.status = 'under_review' AND NEW.deleted_at IS NOT NULL)
    OR (NEW.status <> OLD.status AND NOT (
          NEW.status = 'under_review'
          AND OLD.status IN ('draft', 'peer_reviewed', 'revision_needed')))) THEN
    RAISE EXCEPTION 'only the check and staff decide about evidence' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER artifacts_keep_decisions BEFORE UPDATE ON artifacts
  FOR EACH ROW EXECUTE FUNCTION artifacts_keep_decisions();

ALTER TABLE artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE artifacts FORCE ROW LEVEL SECURITY;
ALTER TABLE artifact_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE artifact_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_links FORCE ROW LEVEL SECURITY;

CREATE POLICY artifacts_owner_read ON artifacts FOR SELECT USING (owner_id = app_user_id());
CREATE POLICY artifacts_owner_insert ON artifacts FOR INSERT
  WITH CHECK (owner_id = app_user_id() AND status = 'uploading' AND verified_version IS NULL
    AND NOT peer_review_enabled
    AND EXISTS (SELECT 1 FROM enrollments e
                 WHERE e.id = artifacts.enrollment_id AND e.user_id = app_user_id()));
CREATE POLICY artifacts_owner_update ON artifacts FOR UPDATE USING (owner_id = app_user_id());
-- Staff see a file only once it has passed its checks (FR-EVD-005).
CREATE POLICY artifacts_staff_read ON artifacts FOR SELECT
  USING (status NOT IN ('uploading', 'quarantined') AND deleted_at IS NULL
    AND (app_has_role('admin') OR EXISTS (
      SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
       WHERE e.id = artifacts.enrollment_id
         AND sc.staff_id = app_user_id() AND app_has_role(sc.role))));
-- The job that checks files.
CREATE POLICY artifacts_system ON artifacts USING (app_has_role('system'));

CREATE POLICY artifact_versions_read ON artifact_versions FOR SELECT
  USING (EXISTS (SELECT 1 FROM artifacts a
                  WHERE a.id = artifact_versions.artifact_id
                    AND (a.owner_id = app_user_id() OR artifact_versions.state = 'ready')));
CREATE POLICY artifact_versions_owner_insert ON artifact_versions FOR INSERT
  WITH CHECK (state = 'uploading' AND scanned_at IS NULL AND EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = artifact_versions.artifact_id AND a.owner_id = app_user_id()));
-- The student says that the upload is done. Everything after that is up to the check.
CREATE POLICY artifact_versions_owner_confirm ON artifact_versions FOR UPDATE
  USING (state = 'uploading' AND EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = artifact_versions.artifact_id AND a.owner_id = app_user_id()))
  WITH CHECK (state = 'checking' AND sha256 IS NULL AND scanned_at IS NULL);
CREATE POLICY artifact_versions_system ON artifact_versions USING (app_has_role('system'));

CREATE POLICY evidence_links_read ON evidence_links FOR SELECT
  USING (EXISTS (SELECT 1 FROM artifacts a WHERE a.id = evidence_links.artifact_id));
-- Only to outcomes of the course that the evidence belongs to.
CREATE POLICY evidence_links_owner_insert ON evidence_links FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM artifacts a
      JOIN enrollments e ON e.id = a.enrollment_id
      JOIN modules m ON m.course_version_id = e.course_version_id
      JOIN outcomes o ON o.module_id = m.id
     WHERE a.id = evidence_links.artifact_id AND a.owner_id = app_user_id()
       AND o.id = evidence_links.outcome_id));
-- What was verified for an outcome stays with it.
CREATE POLICY evidence_links_owner_delete ON evidence_links FOR DELETE
  USING (EXISTS (SELECT 1 FROM artifacts a
                  WHERE a.id = evidence_links.artifact_id AND a.owner_id = app_user_id()
                    AND a.verified_version IS NULL));

GRANT SELECT, INSERT ON artifacts, artifact_versions TO studio_app;
GRANT UPDATE (title, description, status, current_version, captured_on, keep_location, deleted_at)
  ON artifacts TO studio_app;
GRANT UPDATE (state, size_bytes, file_type, rejected_reason, sha256, scanned_at, preview, geo,
              storage_key, check_attempts, next_check_at)
  ON artifact_versions TO studio_app;
GRANT SELECT, INSERT, DELETE ON evidence_links TO studio_app;
