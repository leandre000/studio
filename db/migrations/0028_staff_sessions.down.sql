-- Sessions for staff have no place in the older tables.
ALTER TABLE live_sessions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE live_session_resources NO FORCE ROW LEVEL SECURITY;
ALTER TABLE live_participants NO FORCE ROW LEVEL SECURITY;
ALTER TABLE exercises NO FORCE ROW LEVEL SECURITY;
ALTER TABLE exercise_responses NO FORCE ROW LEVEL SECURITY;
ALTER TABLE projection_tokens NO FORCE ROW LEVEL SECURITY;
DELETE FROM exercise_responses WHERE section_id IS NULL;
DELETE FROM exercises WHERE session_id IN (SELECT id FROM live_sessions WHERE cohort_id IS NULL);
DELETE FROM projection_tokens
 WHERE session_id IN (SELECT id FROM live_sessions WHERE cohort_id IS NULL);
DELETE FROM live_participants
 WHERE session_id IN (SELECT id FROM live_sessions WHERE cohort_id IS NULL);
DELETE FROM live_session_resources
 WHERE session_id IN (SELECT id FROM live_sessions WHERE cohort_id IS NULL);
DELETE FROM live_sessions WHERE cohort_id IS NULL;
ALTER TABLE live_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE live_session_resources FORCE ROW LEVEL SECURITY;
ALTER TABLE live_participants FORCE ROW LEVEL SECURITY;
ALTER TABLE exercises FORCE ROW LEVEL SECURITY;
ALTER TABLE exercise_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE projection_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY exercise_responses_insert ON exercise_responses;
CREATE POLICY exercise_responses_insert ON exercise_responses FOR INSERT
  WITH CHECK (user_id = app_user_id()
    AND EXISTS (SELECT 1 FROM exercises x JOIN live_participants p ON p.session_id = x.session_id
                 WHERE x.id = exercise_responses.exercise_id AND p.user_id = app_user_id())
    AND EXISTS (SELECT 1 FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
                 WHERE s.id = exercise_responses.section_id AND w.owner_id = app_user_id()));
CREATE OR REPLACE FUNCTION app_runs_live(cohort uuid, host uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT app_has_role('admin') OR EXISTS (
    SELECT 1 FROM staff_cohorts sc
     WHERE sc.cohort_id = cohort AND sc.staff_id = app_user_id() AND app_has_role(sc.role)
       AND (host = app_user_id() OR sc.role = 'course_lead'))
$$;
CREATE OR REPLACE FUNCTION app_may_join(cohort uuid, module uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT app_has_role('student') AND EXISTS (
    SELECT 1 FROM enrollments e JOIN modules m ON m.course_version_id = e.course_version_id
     WHERE e.user_id = app_user_id() AND e.cohort_id = cohort AND m.id = module)
$$;
ALTER TABLE exercise_responses ALTER COLUMN section_id SET NOT NULL;
ALTER TABLE live_sessions
  DROP CONSTRAINT live_sessions_staff_share_nothing,
  DROP CONSTRAINT live_sessions_one_audience,
  ALTER COLUMN cohort_id SET NOT NULL,
  ALTER COLUMN module_id SET NOT NULL;
