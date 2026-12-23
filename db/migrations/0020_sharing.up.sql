-- Two ways to let one more person read something: a member of staff gets one section of a
-- workbook (FR-WBK-009), and classmates get a draft that the course lead has opened to them
-- (FR-FDB-005).

-- For the functions below, which run as the owner of the tables.
CREATE POLICY artifacts_inner ON artifacts FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY workbooks_inner ON workbooks FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY workbook_sections_inner ON workbook_sections FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY comments_inner ON comments FOR SELECT TO CURRENT_USER USING (true);

CREATE TABLE section_reviewers (
  section_id uuid PRIMARY KEY REFERENCES workbook_sections (id),
  reviewer_id uuid NOT NULL REFERENCES users (id),
  assigned_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX section_reviewers_reviewer_id_idx ON section_reviewers (reviewer_id);
CREATE INDEX section_reviewers_assigned_by_idx ON section_reviewers (assigned_by);
COMMENT ON TABLE section_reviewers IS
  'A section that one more member of staff reads and comments on, until somebody takes it back.';

ALTER TABLE section_reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE section_reviewers FORCE ROW LEVEL SECURITY;
CREATE POLICY section_reviewers_inner ON section_reviewers FOR SELECT TO CURRENT_USER USING (true);

-- Empty for people without a staff role, so losing the role ends the access as well.
CREATE FUNCTION app_assigned_sections() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(section_id), '{}') FROM section_reviewers
   WHERE reviewer_id = app_user_id() AND (app_has_role('reviewer') OR app_has_role('course_lead'))
$$;
CREATE FUNCTION app_assigned_workbooks() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT workbook_id), '{}') FROM workbook_sections
   WHERE id = ANY (app_assigned_sections())
$$;
-- As in 0016, and now also for a section: who the student is, and which course it belongs to.
CREATE OR REPLACE FUNCTION app_assigned_enrollments() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(enrollment_id), '{}') FROM (
    SELECT enrollment_id FROM review_items
     WHERE assignee_id = app_user_id()
       AND (app_has_role('reviewer') OR app_has_role('course_lead'))
    UNION
    SELECT enrollment_id FROM workbooks WHERE id = ANY (app_assigned_workbooks())) AS given
$$;

CREATE POLICY workbooks_assigned_read ON workbooks FOR SELECT
  USING (id = ANY ((SELECT app_assigned_workbooks())::uuid[]));
-- Whoever was given one section sees the workbook it is in, and none of its other sections.
DROP POLICY workbook_sections_read ON workbook_sections;
CREATE POLICY workbook_sections_read ON workbook_sections FOR SELECT
  USING (id = ANY ((SELECT app_assigned_sections())::uuid[])
    OR EXISTS (
      SELECT 1 FROM workbooks w
       WHERE w.id = workbook_sections.workbook_id
         AND (w.owner_id = app_user_id() OR app_has_role('admin') OR EXISTS (
           SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
            WHERE e.id = w.enrollment_id
              AND sc.staff_id = app_user_id() AND app_has_role(sc.role)))));

-- Whether somebody decides who else reads this: a course lead in their own cohorts, and
-- administrators.
CREATE FUNCTION app_leads_enrollment(enrollment uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT app_has_role('admin') OR (app_has_role('course_lead') AND EXISTS (
    SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
     WHERE e.id = enrollment AND sc.staff_id = app_user_id() AND sc.role = 'course_lead'))
$$;
CREATE FUNCTION app_leads_section(section uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT app_leads_enrollment(w.enrollment_id)
    FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id WHERE s.id = section), false)
$$;
CREATE POLICY section_reviewers_own ON section_reviewers FOR SELECT
  USING (reviewer_id = app_user_id());
CREATE POLICY section_reviewers_leads ON section_reviewers
  USING (app_leads_section(section_id))
  WITH CHECK (app_leads_section(section_id) AND assigned_by = app_user_id());

-- As in 0018, and now whoever was given the section comments like the staff of the cohort.
CREATE OR REPLACE FUNCTION app_part_in_section(section uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT CASE
      WHEN w.owner_id = app_user_id() THEN 'writer'
      WHEN s.id = ANY (app_assigned_sections()) OR EXISTS (
        SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
         WHERE e.id = w.enrollment_id AND sc.staff_id = app_user_id() AND app_has_role(sc.role))
        THEN 'staff'
    END
    FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
   WHERE s.id = section
$$;

-- Drafts of classmates that are open to them now. Sending a draft for review closes it.
CREATE FUNCTION app_peer_drafts() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT a.id), '{}')
    FROM artifacts a
    JOIN enrollments e ON e.id = a.enrollment_id
    JOIN enrollments mine ON mine.cohort_id = e.cohort_id AND mine.user_id = app_user_id()
   WHERE app_has_role('student') AND a.owner_id <> app_user_id()
     AND a.peer_review_enabled AND a.status IN ('draft', 'peer_reviewed')
     AND a.deleted_at IS NULL
$$;
CREATE FUNCTION app_peer_enrollments() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT enrollment_id), '{}') FROM artifacts
   WHERE id = ANY (app_peer_drafts())
$$;
-- Names only, of the classmates whose drafts are open, and of those who wrote about one's own.
CREATE FUNCTION peer_names() RETURNS TABLE (id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.full_name FROM users u WHERE u.id IN (
    SELECT a.owner_id FROM artifacts a WHERE a.id = ANY (app_peer_drafts())
    UNION ALL
    SELECT c.author_id FROM comments c JOIN artifacts a ON a.id = c.artifact_id
     WHERE c.kind = 'peer_feedback' AND a.owner_id = app_user_id())
$$;

CREATE POLICY artifacts_peer_read ON artifacts FOR SELECT
  USING (id = ANY ((SELECT app_peer_drafts())::uuid[]));
-- To say which course it is for.
CREATE POLICY enrollments_peer_read ON enrollments FOR SELECT
  USING (id = ANY ((SELECT app_peer_enrollments())::uuid[]));
-- The trigger below says what they may change.
CREATE POLICY artifacts_peer_update ON artifacts FOR UPDATE
  USING (id = ANY ((SELECT app_peer_drafts())::uuid[]))
  WITH CHECK (status = 'peer_reviewed');
CREATE POLICY artifacts_lead_opens ON artifacts FOR UPDATE
  USING (status IN ('draft', 'peer_reviewed') AND owner_id <> app_user_id()
    AND deleted_at IS NULL AND app_leads_enrollment(enrollment_id));

-- As in 0016, but only for people who can see the review. PostgreSQL does not ask whether a row
-- may be read when a change does not look at it.
DROP POLICY artifacts_staff_decide ON artifacts;
CREATE POLICY artifacts_staff_decide ON artifacts FOR UPDATE
  USING (status = 'under_review' AND owner_id <> app_user_id() AND EXISTS (
    SELECT 1 FROM review_items i WHERE i.artifact_id = artifacts.id AND i.decided_at IS NULL))
  WITH CHECK (status IN ('verified', 'revision_needed'));
DROP FUNCTION app_waits_for_review;

-- As in 0016, and now with feedback from classmates and with who opens a draft to them.
CREATE OR REPLACE FUNCTION artifacts_keep_decisions() RETURNS trigger LANGUAGE plpgsql AS $$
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
  IF NEW.owner_id <> app_user_id() AND NOT (
       NEW.current_version = OLD.current_version
   AND (NEW.title, NEW.description, NEW.captured_on, NEW.keep_location, NEW.deleted_at)
       IS NOT DISTINCT FROM
       (OLD.title, OLD.description, OLD.captured_on, OLD.keep_location, OLD.deleted_at)
   AND CASE
         WHEN NEW.peer_review_enabled <> OLD.peer_review_enabled THEN
           NEW.status = OLD.status
           AND NEW.verified_version IS NOT DISTINCT FROM OLD.verified_version
           AND app_leads_enrollment(NEW.enrollment_id)
         WHEN NEW.status = 'peer_reviewed' THEN
           NEW.verified_version IS NOT DISTINCT FROM OLD.verified_version
           AND NEW.id = ANY (app_peer_drafts())
         WHEN NEW.status = 'verified' THEN
           OLD.status = 'under_review'
           AND NEW.verified_version IS NOT DISTINCT FROM NEW.current_version
         ELSE
           OLD.status = 'under_review' AND NEW.status = 'revision_needed'
           AND NEW.verified_version IS NOT DISTINCT FROM OLD.verified_version
       END) THEN
    RAISE EXCEPTION 'staff only decide about evidence, and classmates only answer' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE comments DROP CONSTRAINT comments_kind_check;
ALTER TABLE comments ADD CONSTRAINT comments_kind_check
  CHECK (kind IN ('comment', 'revision_prompt', 'peer_feedback'));

-- Classmates see what they wrote themselves, and not what staff or others said.
DROP POLICY comments_read ON comments;
CREATE POLICY comments_read ON comments FOR SELECT
  USING (EXISTS (SELECT 1 FROM artifacts a WHERE a.id = comments.artifact_id)
    AND (author_id = app_user_id()
      OR NOT comments.artifact_id = ANY ((SELECT app_peer_drafts())::uuid[])));
DROP POLICY comments_insert ON comments;
CREATE POLICY comments_insert ON comments FOR INSERT
  WITH CHECK (author_id = app_user_id() AND state = 'open' AND EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = comments.artifact_id
       AND CASE
             WHEN a.owner_id = app_user_id() THEN comments.kind = 'comment'
             WHEN a.id = ANY ((SELECT app_peer_drafts())::uuid[])
               THEN comments.kind = 'peer_feedback'
             ELSE comments.kind <> 'peer_feedback' END));
DROP POLICY comments_update ON comments;
CREATE POLICY comments_update ON comments FOR UPDATE
  USING (kind = 'revision_prompt'
    AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = comments.artifact_id)
    AND NOT comments.artifact_id = ANY ((SELECT app_peer_drafts())::uuid[]))
  WITH CHECK (EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = comments.artifact_id
       AND CASE WHEN a.owner_id = app_user_id() THEN state = 'addressed'
                ELSE state = 'resolved' END));

GRANT SELECT, INSERT, DELETE ON section_reviewers TO studio_app;
GRANT UPDATE (peer_review_enabled) ON artifacts TO studio_app;
REVOKE EXECUTE ON FUNCTION
  app_assigned_sections, app_assigned_workbooks, app_leads_enrollment, app_leads_section,
  app_peer_drafts, app_peer_enrollments, peer_names FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app_assigned_sections, app_assigned_workbooks, app_leads_enrollment, app_leads_section,
  app_peer_drafts, app_peer_enrollments, peer_names TO studio_app;
