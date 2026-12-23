DROP POLICY notifications_append ON notifications;
-- The policies would otherwise hide the rows from the owner of the table.
ALTER TABLE notifications NO FORCE ROW LEVEL SECURITY;
DELETE FROM notifications WHERE section_id IS NOT NULL;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications
  DROP COLUMN section_id,
  DROP CONSTRAINT notifications_review_of_evidence,
  ALTER COLUMN artifact_id SET NOT NULL;
CREATE POLICY notifications_append ON notifications FOR INSERT
  WITH CHECK (read_at IS NULL AND user_id <> app_user_id()
    AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = notifications.artifact_id));

DROP POLICY comments_section_update ON comments;
DROP POLICY comments_section_insert ON comments;
DROP POLICY comments_section_read ON comments;
DROP FUNCTION app_part_in_section;
ALTER TABLE comments NO FORCE ROW LEVEL SECURITY;
DELETE FROM comments WHERE section_id IS NOT NULL AND parent_id IS NOT NULL;
DELETE FROM comments WHERE section_id IS NOT NULL;
ALTER TABLE comments FORCE ROW LEVEL SECURITY;
ALTER TABLE comments
  DROP COLUMN parent_id,
  DROP COLUMN section_id,
  DROP COLUMN quote,
  DROP COLUMN quote_before,
  ALTER COLUMN artifact_id SET NOT NULL;
COMMENT ON COLUMN comments.state IS
  'A request is addressed once the student sends the work again, and resolved once it is verified.';
