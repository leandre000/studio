DROP FUNCTION mandatory_completion;
DROP POLICY teaching_resources_staff_insert ON teaching_resources;
DELETE FROM teaching_resources WHERE track_id IS NOT NULL;
ALTER TABLE teaching_resources
  DROP COLUMN track_id,
  ALTER COLUMN module_id SET NOT NULL;
CREATE POLICY teaching_resources_staff_insert ON teaching_resources FOR INSERT
  WITH CHECK (uploader_id = app_user_id() AND state = 'uploading' AND scanned_at IS NULL
    AND (app_has_role('reviewer') OR app_has_role('course_lead') OR app_has_role('admin'))
    AND EXISTS (SELECT 1 FROM modules m WHERE m.id = teaching_resources.module_id));
DROP TABLE quiz_attempts;
DROP TABLE lesson_progress;
DROP TABLE learning_versions;
DROP FUNCTION learning_versions_keep;
DROP TABLE learning_tracks;
DROP FUNCTION app_edits_track;
DROP FUNCTION app_is_staff;
