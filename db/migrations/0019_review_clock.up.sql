-- The warning that a student has waited almost too long for an answer (FR-NTF-001), and the
-- daily summary for staff (FR-NTF-003). A job sends both, so nobody is signed in here.
ALTER TABLE review_items ADD COLUMN warned_at timestamptz;
COMMENT ON COLUMN review_items.warned_at IS 'When staff were told that the answer is due.';

ALTER TABLE notification_prefs
  ADD COLUMN summary_email boolean NOT NULL DEFAULT false,
  ADD COLUMN last_summary_on date;
COMMENT ON COLUMN notification_prefs.last_summary_on IS 'The day in Rwanda of the last summary.';

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'evidence_verified', 'revision_requested', 'new_feedback', 'review_assigned', 'review_due'));

-- For the functions below, which run as the owner of the tables.
DROP POLICY notification_prefs_inner ON notification_prefs;
CREATE POLICY notification_prefs_inner ON notification_prefs TO CURRENT_USER USING (true);
CREATE POLICY staff_cohorts_inner ON staff_cohorts FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY cohorts_inner ON cohorts FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY enrollments_inner ON enrollments FOR SELECT TO CURRENT_USER USING (true);

CREATE POLICY notifications_system_append ON notifications FOR INSERT
  WITH CHECK (app_has_role('system') AND read_at IS NULL);

-- Marks work that was sent at this moment or before and has no answer yet, once, and says who
-- should hear of it: the reviewer who has it. If nobody has it, the course leads of the cohort,
-- then its reviewers, then the administrators.
CREATE FUNCTION claim_due_reviews(sent_before timestamptz)
RETURNS TABLE (review_item_id uuid, artifact_id uuid, title text, person uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH due AS (
    UPDATE review_items i SET warned_at = now()
      FROM artifacts a, enrollments e, cohorts h
     WHERE app_has_role('system')
       AND i.warned_at IS NULL AND i.first_response_at IS NULL AND i.decided_at IS NULL
       AND i.submitted_at <= sent_before
       AND a.id = i.artifact_id AND a.deleted_at IS NULL
       AND e.id = i.enrollment_id AND h.id = e.cohort_id AND NOT h.is_sandbox
    RETURNING i.id, i.artifact_id, a.title, i.assignee_id, e.cohort_id
  ), ranked AS (
    SELECT due.*, staff.person, rank() OVER (PARTITION BY due.id ORDER BY staff.place) AS place
      FROM due CROSS JOIN LATERAL (
        SELECT r.user_id AS person,
               min(CASE WHEN r.role = 'admin' THEN 4
                        WHEN r.user_id = due.assignee_id THEN 1
                        WHEN sc.role = 'course_lead' THEN 2
                        WHEN sc.role = 'reviewer' THEN 3 END) AS place
          FROM user_roles r
          JOIN users u ON u.id = r.user_id AND u.status = 'active' AND u.deleted_at IS NULL
          LEFT JOIN staff_cohorts sc
            ON sc.staff_id = r.user_id AND sc.cohort_id = due.cohort_id AND sc.role = r.role
         WHERE r.role IN ('reviewer', 'course_lead', 'admin')
         GROUP BY r.user_id) AS staff
     WHERE staff.place IS NOT NULL
  )
  SELECT id, ranked.artifact_id, ranked.title, ranked.person FROM ranked WHERE place = 1
$$;

-- From seven in the morning in Rwanda: who asked for a summary and has not had one that day, and
-- what waits for them.
CREATE FUNCTION claim_summaries(moment timestamptz, due_before timestamptz, late_before timestamptz)
RETURNS TABLE (person uuid, waiting int, due int, late int)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH asked AS (
    UPDATE notification_prefs p SET last_summary_on = local.day
      FROM users u,
           (SELECT (moment AT TIME ZONE 'Africa/Kigali')::date AS day,
                   (moment AT TIME ZONE 'Africa/Kigali')::time AS hour) AS local
     WHERE app_has_role('system') AND p.summary_email AND local.hour >= '07:00'
       AND (p.last_summary_on IS NULL OR p.last_summary_on < local.day)
       AND u.id = p.user_id AND u.status = 'active' AND u.deleted_at IS NULL
    RETURNING p.user_id
  )
  SELECT asked.user_id, count(*)::int,
         (count(*) FILTER (WHERE i.first_response_at IS NULL
                             AND i.submitted_at <= due_before AND i.submitted_at > late_before))::int,
         (count(*) FILTER (WHERE i.first_response_at IS NULL
                             AND i.submitted_at <= late_before))::int
    FROM asked
    JOIN review_items i ON i.decided_at IS NULL
    JOIN artifacts a ON a.id = i.artifact_id AND a.deleted_at IS NULL
    JOIN enrollments e ON e.id = i.enrollment_id
    JOIN cohorts h ON h.id = e.cohort_id AND NOT h.is_sandbox
   WHERE EXISTS (
     SELECT 1 FROM user_roles r
      WHERE r.user_id = asked.user_id AND (
        r.role = 'admin'
        OR (r.role IN ('reviewer', 'course_lead') AND i.assignee_id = r.user_id)
        OR EXISTS (SELECT 1 FROM staff_cohorts sc
                    WHERE sc.staff_id = r.user_id AND sc.role = r.role
                      AND sc.cohort_id = e.cohort_id)))
   GROUP BY asked.user_id
$$;

CREATE OR REPLACE FUNCTION wants_email(person uuid, about text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    (SELECT CASE WHEN about IN ('review_assigned', 'review_due') THEN reviews_email
                 ELSE feedback_email END
       FROM notification_prefs WHERE user_id = person), true)
$$;

REVOKE EXECUTE ON FUNCTION claim_due_reviews, claim_summaries FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_due_reviews, claim_summaries TO studio_app;
