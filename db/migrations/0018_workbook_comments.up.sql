-- Comments beside the text of a workbook (FR-WBK-009, FR-FDB-001). They use the same table as
-- what is said about evidence. The place in the text is kept as the words themselves, because
-- the student goes on writing around them.
ALTER TABLE comments
  ALTER COLUMN artifact_id DROP NOT NULL,
  ADD COLUMN section_id uuid REFERENCES workbook_sections (id),
  ADD COLUMN parent_id uuid,
  ADD COLUMN quote text NOT NULL DEFAULT '',
  ADD COLUMN quote_before text NOT NULL DEFAULT '',
  ADD CONSTRAINT comments_about_one_thing CHECK ((artifact_id IS NULL) <> (section_id IS NULL)),
  ADD CONSTRAINT comments_quote_text CHECK (
    (section_id IS NOT NULL AND parent_id IS NULL) OR (quote = '' AND quote_before = '')),
  ADD CONSTRAINT comments_section_kind CHECK (section_id IS NULL OR kind = 'comment'),
  ADD CONSTRAINT comments_id_section_id_key UNIQUE (id, section_id),
  -- An answer stays beside the section that the comment is about.
  ADD FOREIGN KEY (parent_id, section_id) REFERENCES comments (id, section_id),
  ADD CONSTRAINT comments_parent_section CHECK (parent_id IS NULL OR section_id IS NOT NULL);
CREATE INDEX comments_section_id_idx ON comments (section_id, created_at);
CREATE INDEX comments_parent_id_idx ON comments (parent_id);
COMMENT ON COLUMN comments.parent_id IS
  'The comment this one answers. Beside a workbook, the first one carries the state of all.';
COMMENT ON COLUMN comments.quote IS 'The words it is about. Empty for the whole section.';
COMMENT ON COLUMN comments.quote_before IS
  'The words just before them, to find the right place when the same words come twice.';
COMMENT ON COLUMN comments.state IS
  'A request is addressed once the student says so or sends the work again, and staff resolve it.';

-- What somebody is to a section: its writer, a member of staff who may comment, or neither.
-- Administrators read workbooks, and leave the comments to the staff of the cohort (TDB 5.3).
CREATE FUNCTION app_part_in_section(section uuid) RETURNS text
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

CREATE POLICY comments_section_read ON comments FOR SELECT
  USING (EXISTS (SELECT 1 FROM workbook_sections s WHERE s.id = comments.section_id));
-- Staff begin. Both sides answer.
CREATE POLICY comments_section_insert ON comments FOR INSERT
  WITH CHECK (author_id = app_user_id() AND state = 'open'
    AND CASE app_part_in_section(section_id)
          WHEN 'staff' THEN true
          WHEN 'writer' THEN parent_id IS NOT NULL
          ELSE false END);
-- The student says that something was changed. Whether that settles it is for staff.
CREATE POLICY comments_section_update ON comments FOR UPDATE
  USING (parent_id IS NULL AND CASE app_part_in_section(section_id)
          WHEN 'staff' THEN true
          WHEN 'writer' THEN state = 'open'
          ELSE false END)
  WITH CHECK (CASE app_part_in_section(section_id)
          WHEN 'staff' THEN state IN ('open', 'resolved')
          WHEN 'writer' THEN state = 'addressed'
          ELSE false END);

ALTER TABLE notifications
  ALTER COLUMN artifact_id DROP NOT NULL,
  ADD COLUMN section_id uuid REFERENCES workbook_sections (id),
  ADD CONSTRAINT notifications_about_one_thing
    CHECK ((artifact_id IS NULL) <> (section_id IS NULL)),
  ADD CONSTRAINT notifications_review_of_evidence
    CHECK (review_item_id IS NULL OR artifact_id IS NOT NULL);
CREATE INDEX notifications_section_id_idx ON notifications (section_id);
-- Ten comments beside one section are one piece of news, until it is read.
CREATE UNIQUE INDEX notifications_unread_section_idx ON notifications (user_id, section_id)
  WHERE read_at IS NULL AND section_id IS NOT NULL;

DROP POLICY notifications_append ON notifications;
-- Only about work that the sender can see, and never to oneself.
CREATE POLICY notifications_append ON notifications FOR INSERT
  WITH CHECK (read_at IS NULL AND user_id <> app_user_id()
    AND (EXISTS (SELECT 1 FROM artifacts a WHERE a.id = notifications.artifact_id)
      OR app_part_in_section(section_id) IS NOT NULL));

REVOKE EXECUTE ON FUNCTION app_part_in_section FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_part_in_section TO studio_app;
