-- Where RCIL used the work of a student: a research brief, or something a community does
-- (FR-ANL-007). Staff write it down, and it goes together with the paper.
CREATE TABLE adoptions (
  id uuid PRIMARY KEY,
  publication_id uuid NOT NULL REFERENCES publications (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('research_brief', 'community_initiative')),
  title text NOT NULL CHECK (title <> ''),
  adopted_on date NOT NULL,
  recorded_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN adoptions.title IS 'The name of the brief or the initiative.';
CREATE INDEX adoptions_publication_id_idx ON adoptions (publication_id);
CREATE INDEX adoptions_recorded_by_idx ON adoptions (recorded_by);

ALTER TABLE adoptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE adoptions FORCE ROW LEVEL SECURITY;
-- Whoever can read the paper: its author, the course leads of the cohort, and administrators.
CREATE POLICY adoptions_read ON adoptions FOR SELECT
  USING (EXISTS (SELECT 1 FROM publications p WHERE p.id = adoptions.publication_id));
-- Only for approved work, and never by its author.
CREATE POLICY adoptions_staff_insert ON adoptions FOR INSERT
  WITH CHECK (recorded_by = app_user_id()
    AND (app_has_role('course_lead') OR app_has_role('admin'))
    AND EXISTS (SELECT 1 FROM publications p
                 WHERE p.id = adoptions.publication_id AND p.author_id <> app_user_id()
                   AND p.status IN ('approved', 'published')));
CREATE POLICY adoptions_staff_delete ON adoptions FOR DELETE
  USING ((app_has_role('course_lead') OR app_has_role('admin'))
    AND EXISTS (SELECT 1 FROM publications p
                 WHERE p.id = adoptions.publication_id AND p.author_id <> app_user_id()));
GRANT SELECT, INSERT, DELETE ON adoptions TO studio_app;
