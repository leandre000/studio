DROP FUNCTION erase_published, paper_approvers;
CREATE OR REPLACE FUNCTION wants_email(person uuid, about text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    (SELECT CASE WHEN about IN ('review_assigned', 'review_due') THEN reviews_email
                 ELSE feedback_email END
       FROM notification_prefs WHERE user_id = person), true)
$$;
DROP POLICY notifications_paper_append ON notifications;
ALTER TABLE notifications NO FORCE ROW LEVEL SECURITY;
DELETE FROM notifications WHERE publication_id IS NOT NULL;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'evidence_verified', 'revision_requested', 'new_feedback', 'review_assigned', 'review_due'));
ALTER TABLE notifications DROP CONSTRAINT notifications_about_one_thing;
ALTER TABLE notifications ADD CONSTRAINT notifications_about_one_thing
  CHECK ((artifact_id IS NULL) <> (section_id IS NULL));
ALTER TABLE notifications DROP COLUMN publication_id;
REVOKE INSERT ON files_to_remove FROM studio_app;
DROP POLICY enrollments_system_read ON enrollments;
DROP POLICY cohorts_system_read ON cohorts;
DROP POLICY course_versions_system_read ON course_versions;
DROP POLICY courses_system_read ON courses;
DROP TABLE report_releases, reports, portfolio_items, portfolios, publications CASCADE;
DROP FUNCTION publications_keep_decisions;
DROP INDEX consents_document_idx;
ALTER TABLE consents NO FORCE ROW LEVEL SECURITY;
DELETE FROM consents WHERE kind <> 'privacy_notice';
ALTER TABLE consents FORCE ROW LEVEL SECURITY;
ALTER TABLE consents ADD CONSTRAINT consents_user_id_kind_document_version_key
  UNIQUE (user_id, kind, document_version);
ALTER TABLE consents DROP CONSTRAINT consents_kind_check;
ALTER TABLE consents ADD CONSTRAINT consents_kind_check CHECK (kind IN ('privacy_notice'));
ALTER TABLE consents DROP COLUMN about_id;
