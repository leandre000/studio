REVOKE UPDATE (verified_version) ON artifacts FROM studio_app;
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
  RETURN NEW;
END $$;
DROP POLICY artifacts_staff_decide ON artifacts;
DROP POLICY artifacts_assigned_read ON artifacts;
DROP POLICY users_assigned_read ON users;
DROP POLICY enrollments_assigned_read ON enrollments;
DROP TABLE comments;
DROP TABLE review_items;
DROP FUNCTION review_items_keep_decisions;
DROP FUNCTION review_items_same_reviewer;
DROP FUNCTION review_staff;
DROP FUNCTION staff_names;
DROP FUNCTION app_assigned_enrollments;
DROP FUNCTION app_assigned_artifacts;
DROP FUNCTION app_waits_for_review;
