CREATE OR REPLACE FUNCTION wants_email(person uuid, about text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    (SELECT CASE about WHEN 'review_assigned' THEN reviews_email ELSE feedback_email END
       FROM notification_prefs WHERE user_id = person), true)
$$;
DROP FUNCTION claim_due_reviews, claim_summaries;
DROP POLICY notifications_system_append ON notifications;
DROP POLICY enrollments_inner ON enrollments;
DROP POLICY cohorts_inner ON cohorts;
DROP POLICY staff_cohorts_inner ON staff_cohorts;
DROP POLICY notification_prefs_inner ON notification_prefs;
CREATE POLICY notification_prefs_inner ON notification_prefs FOR SELECT
  TO CURRENT_USER USING (true);

ALTER TABLE notifications NO FORCE ROW LEVEL SECURITY;
DELETE FROM notifications WHERE kind = 'review_due';
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (
  kind IN ('evidence_verified', 'revision_requested', 'new_feedback', 'review_assigned'));
ALTER TABLE notification_prefs DROP COLUMN last_summary_on, DROP COLUMN summary_email;
ALTER TABLE review_items DROP COLUMN warned_at;
