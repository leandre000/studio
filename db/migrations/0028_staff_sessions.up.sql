-- Live training for staff, in the same Live Studio (FR-SLS-009). A session without a cohort and
-- a module is for staff only. Its files come from the Learning Space. Staff have no workbook, so
-- they answer an exercise away from the studio, and only say when they are done.
ALTER TABLE live_sessions
  ALTER COLUMN cohort_id DROP NOT NULL,
  ALTER COLUMN module_id DROP NOT NULL,
  ADD CONSTRAINT live_sessions_one_audience CHECK ((cohort_id IS NULL) = (module_id IS NULL)),
  ADD CONSTRAINT live_sessions_staff_share_nothing
    CHECK (cohort_id IS NOT NULL OR spotlight_user_id IS NULL);
COMMENT ON COLUMN live_sessions.cohort_id IS 'Empty when the session is for staff.';
ALTER TABLE exercise_responses ALTER COLUMN section_id DROP NOT NULL;
COMMENT ON COLUMN exercise_responses.section_id IS
  'The answer. Empty in a session for staff, who only say that they are done.';

CREATE OR REPLACE FUNCTION app_runs_live(cohort uuid, host uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT app_has_role('admin') OR (cohort IS NULL AND host = app_user_id() AND app_is_staff())
    OR EXISTS (
    SELECT 1 FROM staff_cohorts sc
     WHERE sc.cohort_id = cohort AND sc.staff_id = app_user_id() AND app_has_role(sc.role)
       AND (host = app_user_id() OR sc.role = 'course_lead'))
$$;
CREATE OR REPLACE FUNCTION app_may_join(cohort uuid, module uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN cohort IS NULL THEN app_is_staff()
    ELSE app_has_role('student') AND EXISTS (
      SELECT 1 FROM enrollments e JOIN modules m ON m.course_version_id = e.course_version_id
       WHERE e.user_id = app_user_id() AND e.cohort_id = cohort AND m.id = module) END
$$;

DROP POLICY exercise_responses_insert ON exercise_responses;
CREATE POLICY exercise_responses_insert ON exercise_responses FOR INSERT
  WITH CHECK (user_id = app_user_id()
    AND EXISTS (SELECT 1 FROM exercises x
                  JOIN live_participants p ON p.session_id = x.session_id
                  JOIN live_sessions s ON s.id = x.session_id
                 WHERE x.id = exercise_responses.exercise_id AND p.user_id = app_user_id()
                   AND (s.cohort_id IS NULL) = (exercise_responses.section_id IS NULL))
    AND (section_id IS NULL OR EXISTS (
      SELECT 1 FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
       WHERE s.id = exercise_responses.section_id AND w.owner_id = app_user_id())));
