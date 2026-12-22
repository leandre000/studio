-- What a course asks students to write in each module (FR-WBK-006).
ALTER TABLE modules ADD COLUMN section_titles text[] NOT NULL
  DEFAULT '{Introduction,Methodology,Findings}' CHECK (cardinality(section_titles) > 0);

CREATE TABLE workbooks (
  id uuid PRIMARY KEY,
  enrollment_id uuid NOT NULL REFERENCES enrollments (id),
  module_id uuid NOT NULL REFERENCES modules (id),
  owner_id uuid NOT NULL REFERENCES users (id),
  active_seconds int NOT NULL DEFAULT 0,
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (enrollment_id, module_id)
);
CREATE INDEX workbooks_owner_id_idx ON workbooks (owner_id);
COMMENT ON COLUMN workbooks.last_active_at IS
  'The last sign of typing. Time counts as writing only up to 5 minutes after it.';

CREATE TABLE workbook_sections (
  id uuid PRIMARY KEY,
  workbook_id uuid NOT NULL REFERENCES workbooks (id) ON DELETE CASCADE,
  position int NOT NULL,
  title text NOT NULL,
  maturity text NOT NULL DEFAULT 'outline'
    CHECK (maturity IN ('outline', 'drafting', 'revising', 'final')),
  revision int NOT NULL DEFAULT 0,
  content_md text NOT NULL DEFAULT '',
  content_html_clean text NOT NULL DEFAULT '',
  word_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workbook_id, position)
);
COMMENT ON COLUMN workbook_sections.revision IS
  'Goes up with every save. A save based on an older one is refused, so nothing is overwritten.';
COMMENT ON COLUMN workbook_sections.content_html_clean IS
  'Made from content_md by the API, with everything unsafe taken out.';

CREATE TABLE workbook_versions (
  id uuid PRIMARY KEY,
  section_id uuid NOT NULL REFERENCES workbook_sections (id) ON DELETE CASCADE,
  revision int NOT NULL,
  content_md text NOT NULL,
  word_count int NOT NULL,
  saved_by uuid NOT NULL REFERENCES users (id),
  authored_by text NOT NULL DEFAULT 'human' CHECK (authored_by IN ('human', 'ai_assisted', 'ai')),
  retained_reason text CHECK (retained_reason IN ('submitted', 'verified', 'published')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section_id, revision)
);
COMMENT ON COLUMN workbook_versions.retained_reason IS 'When set, the version is never deleted.';

CREATE TRIGGER workbooks_updated_at BEFORE UPDATE ON workbooks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER workbook_sections_updated_at BEFORE UPDATE ON workbook_sections
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE workbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbooks FORCE ROW LEVEL SECURITY;
ALTER TABLE workbook_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbook_sections FORCE ROW LEVEL SECURITY;
ALTER TABLE workbook_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbook_versions FORCE ROW LEVEL SECURITY;

-- Students write in their own workbooks. Staff of the cohort, and administrators, may read.
CREATE POLICY workbooks_owner_read ON workbooks FOR SELECT USING (owner_id = app_user_id());
CREATE POLICY workbooks_staff_read ON workbooks FOR SELECT
  USING (app_has_role('admin') OR EXISTS (
    SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
     WHERE e.id = workbooks.enrollment_id
       AND sc.staff_id = app_user_id() AND app_has_role(sc.role)));
-- Only for a module of a course the student has joined.
CREATE POLICY workbooks_owner_insert ON workbooks FOR INSERT
  WITH CHECK (owner_id = app_user_id() AND EXISTS (
    SELECT 1 FROM enrollments e JOIN modules m ON m.course_version_id = e.course_version_id
     WHERE e.id = workbooks.enrollment_id AND e.user_id = app_user_id()
       AND m.id = workbooks.module_id));
CREATE POLICY workbooks_owner_update ON workbooks FOR UPDATE USING (owner_id = app_user_id());

CREATE POLICY workbook_sections_read ON workbook_sections FOR SELECT
  USING (EXISTS (SELECT 1 FROM workbooks w WHERE w.id = workbook_sections.workbook_id));
CREATE POLICY workbook_sections_owner_insert ON workbook_sections FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM workbooks w
                       WHERE w.id = workbook_sections.workbook_id AND w.owner_id = app_user_id()));
CREATE POLICY workbook_sections_owner_update ON workbook_sections FOR UPDATE
  USING (EXISTS (SELECT 1 FROM workbooks w
                  WHERE w.id = workbook_sections.workbook_id AND w.owner_id = app_user_id()));

-- Earlier versions are for the student alone.
CREATE POLICY workbook_versions_owner ON workbook_versions
  USING (EXISTS (SELECT 1 FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
                  WHERE s.id = workbook_versions.section_id AND w.owner_id = app_user_id()))
  WITH CHECK (saved_by = app_user_id() AND EXISTS (
    SELECT 1 FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
     WHERE s.id = workbook_versions.section_id AND w.owner_id = app_user_id()));
CREATE POLICY workbook_versions_keep ON workbook_versions AS RESTRICTIVE FOR DELETE
  USING (retained_reason IS NULL AND created_at < now() - interval '30 days');

GRANT SELECT, INSERT ON workbooks, workbook_sections TO studio_app;
GRANT UPDATE (active_seconds, last_active_at) ON workbooks TO studio_app;
GRANT UPDATE (maturity, revision, content_md, content_html_clean, word_count)
  ON workbook_sections TO studio_app;
GRANT SELECT, INSERT, DELETE ON workbook_versions TO studio_app;
