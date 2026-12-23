REVOKE UPDATE (peer_review_enabled) ON artifacts FROM studio_app;
DROP POLICY comments_update ON comments;
CREATE POLICY comments_update ON comments FOR UPDATE
  USING (kind = 'revision_prompt'
    AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = comments.artifact_id))
  WITH CHECK (EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = comments.artifact_id
       AND CASE WHEN a.owner_id = app_user_id() THEN state = 'addressed'
                ELSE state = 'resolved' END));
DROP POLICY comments_insert ON comments;
CREATE POLICY comments_insert ON comments FOR INSERT
  WITH CHECK (author_id = app_user_id() AND state = 'open' AND EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = comments.artifact_id
       AND (a.owner_id <> app_user_id() OR comments.kind = 'comment')));
DROP POLICY comments_read ON comments;
CREATE POLICY comments_read ON comments FOR SELECT
  USING (EXISTS (SELECT 1 FROM artifacts a WHERE a.id = comments.artifact_id));
-- The policies would otherwise hide the rows from the owner of the table.
ALTER TABLE comments NO FORCE ROW LEVEL SECURITY;
DELETE FROM comments WHERE kind = 'peer_feedback';
ALTER TABLE comments FORCE ROW LEVEL SECURITY;
ALTER TABLE comments DROP CONSTRAINT comments_kind_check;
ALTER TABLE comments ADD CONSTRAINT comments_kind_check
  CHECK (kind IN ('comment', 'revision_prompt'));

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
       OLD.status = 'under_review'
   AND NEW.current_version = OLD.current_version
   AND (NEW.title, NEW.description, NEW.captured_on, NEW.keep_location, NEW.deleted_at)
       IS NOT DISTINCT FROM
       (OLD.title, OLD.description, OLD.captured_on, OLD.keep_location, OLD.deleted_at)
   AND ((NEW.status = 'verified' AND NEW.verified_version IS NOT DISTINCT FROM NEW.current_version)
     OR (NEW.status = 'revision_needed'
         AND NEW.verified_version IS NOT DISTINCT FROM OLD.verified_version))) THEN
    RAISE EXCEPTION 'staff only decide about evidence' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION app_waits_for_review(artifact uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM review_items WHERE artifact_id = artifact AND decided_at IS NULL)
$$;
REVOKE EXECUTE ON FUNCTION app_waits_for_review FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_waits_for_review TO studio_app;
DROP POLICY artifacts_staff_decide ON artifacts;
CREATE POLICY artifacts_staff_decide ON artifacts FOR UPDATE
  USING (status = 'under_review' AND owner_id <> app_user_id() AND app_waits_for_review(id))
  WITH CHECK (status IN ('verified', 'revision_needed'));
DROP POLICY artifacts_lead_opens ON artifacts;
DROP POLICY artifacts_peer_update ON artifacts;
DROP POLICY enrollments_peer_read ON enrollments;
DROP POLICY artifacts_peer_read ON artifacts;
DROP FUNCTION peer_names;
DROP FUNCTION app_peer_enrollments;
DROP FUNCTION app_peer_drafts;

CREATE OR REPLACE FUNCTION app_part_in_section(section uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT CASE
      WHEN w.owner_id = app_user_id() THEN 'writer'
      WHEN EXISTS (
        SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
         WHERE e.id = w.enrollment_id AND sc.staff_id = app_user_id() AND app_has_role(sc.role))
        THEN 'staff'
    END
    FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
   WHERE s.id = section
$$;
DROP POLICY workbook_sections_read ON workbook_sections;
CREATE POLICY workbook_sections_read ON workbook_sections FOR SELECT
  USING (EXISTS (SELECT 1 FROM workbooks w WHERE w.id = workbook_sections.workbook_id));
DROP POLICY workbooks_assigned_read ON workbooks;
CREATE OR REPLACE FUNCTION app_assigned_enrollments() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT enrollment_id), '{}') FROM review_items
   WHERE assignee_id = app_user_id() AND (app_has_role('reviewer') OR app_has_role('course_lead'))
$$;
DROP TABLE section_reviewers;
DROP FUNCTION app_leads_section;
DROP FUNCTION app_leads_enrollment;
DROP FUNCTION app_assigned_workbooks;
DROP FUNCTION app_assigned_sections;
DROP POLICY comments_inner ON comments;
DROP POLICY workbook_sections_inner ON workbook_sections;
DROP POLICY workbooks_inner ON workbooks;
DROP POLICY artifacts_inner ON artifacts;
