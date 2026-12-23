-- Evidence that waits for a member of staff, and what they and the student say about it.
CREATE TABLE review_items (
  id uuid PRIMARY KEY,
  enrollment_id uuid NOT NULL REFERENCES enrollments (id),
  artifact_id uuid NOT NULL REFERENCES artifacts (id),
  version_no int NOT NULL,
  note text NOT NULL DEFAULT '',
  assignee_id uuid REFERENCES users (id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  first_response_at timestamptz,
  decided_at timestamptz,
  decided_by uuid REFERENCES users (id),
  decision text CHECK (decision IN ('verified', 'revision_requested')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (artifact_id, version_no) REFERENCES artifact_versions (artifact_id, version_no),
  CHECK ((decision IS NULL) = (decided_at IS NULL) AND (decision IS NULL) = (decided_by IS NULL)),
  CHECK (decided_at IS NULL OR first_response_at IS NOT NULL)
);
COMMENT ON COLUMN review_items.version_no IS
  'The version to look at. A newer one that arrives meanwhile takes its place.';
COMMENT ON COLUMN review_items.note IS 'What the student wants the reviewer to know.';
COMMENT ON COLUMN review_items.first_response_at IS
  'The first answer of any kind. It stops the clock (FR-REV-006).';
CREATE UNIQUE INDEX review_items_open_idx ON review_items (artifact_id) WHERE decided_at IS NULL;
CREATE INDEX review_items_queue_idx ON review_items (submitted_at) WHERE decided_at IS NULL;
CREATE INDEX review_items_artifact_id_idx ON review_items (artifact_id, submitted_at);
CREATE INDEX review_items_enrollment_id_idx ON review_items (enrollment_id);
CREATE INDEX review_items_assignee_id_idx ON review_items (assignee_id, submitted_at);

CREATE TABLE comments (
  id uuid PRIMARY KEY,
  artifact_id uuid NOT NULL REFERENCES artifacts (id),
  author_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment', 'revision_prompt')),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'addressed', 'resolved')),
  body text NOT NULL CHECK (body <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_artifact_id_idx ON comments (artifact_id, created_at);
COMMENT ON COLUMN comments.state IS
  'A request is addressed once the student sends the work again, and resolved once it is verified.';

CREATE TRIGGER review_items_updated_at BEFORE UPDATE ON review_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER comments_updated_at BEFORE UPDATE ON comments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- The functions below read this table as its owner, so that the policies that use them do not
-- call each other in a loop.
CREATE POLICY review_items_inner ON review_items TO CURRENT_USER USING (true);

-- Enrollments with something assigned to the person who asks. Empty for people without a staff
-- role, so losing the role ends the access as well.
CREATE FUNCTION app_assigned_enrollments() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT enrollment_id), '{}') FROM review_items
   WHERE assignee_id = app_user_id() AND (app_has_role('reviewer') OR app_has_role('course_lead'))
$$;

-- The same for the evidence itself. Here because review_items_owner_insert reads artifacts.
CREATE FUNCTION app_assigned_artifacts() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT artifact_id), '{}') FROM review_items
   WHERE assignee_id = app_user_id() AND (app_has_role('reviewer') OR app_has_role('course_lead'))
$$;
CREATE FUNCTION app_waits_for_review(artifact uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM review_items WHERE artifact_id = artifact AND decided_at IS NULL)
$$;

-- What names a reviewer may be given, and shown with. Names of staff only.
CREATE FUNCTION staff_names(ids uuid[]) RETURNS TABLE (id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.full_name FROM users u
   WHERE app_user_id() IS NOT NULL AND u.id = ANY (ids) AND EXISTS (
     SELECT 1 FROM user_roles r
      WHERE r.user_id = u.id AND r.role IN ('reviewer', 'course_lead', 'admin'))
$$;

-- Everybody who can be given a review, and how many they have. For those who hand them out.
CREATE FUNCTION review_staff() RETURNS TABLE (id uuid, full_name text, open_reviews int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.full_name,
         (SELECT count(*)::int FROM review_items i
           WHERE i.assignee_id = u.id AND i.decided_at IS NULL)
    FROM users u
   WHERE (app_has_role('admin') OR app_has_role('course_lead'))
     AND u.status = 'active' AND u.deleted_at IS NULL AND EXISTS (
       SELECT 1 FROM user_roles r
        WHERE r.user_id = u.id AND r.role IN ('reviewer', 'course_lead'))
   ORDER BY u.full_name
$$;

-- Work that comes back goes to the person who had it, and nobody picks their own reviewer.
CREATE FUNCTION review_items_same_reviewer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  NEW.assignee_id := (SELECT i.assignee_id FROM review_items i
                       WHERE i.artifact_id = NEW.artifact_id
                       ORDER BY i.submitted_at DESC LIMIT 1);
  RETURN NEW;
END $$;
CREATE TRIGGER review_items_same_reviewer BEFORE INSERT ON review_items
  FOR EACH ROW WHEN (app_user_id() IS NOT NULL) EXECUTE FUNCTION review_items_same_reviewer();

CREATE FUNCTION review_items_keep_decisions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.decided_at IS NOT NULL THEN
    RAISE EXCEPTION 'this review is decided' USING ERRCODE = '42501';
  END IF;
  IF app_has_role('system') OR app_user_id() IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.version_no <> OLD.version_no
     OR (OLD.first_response_at IS NOT NULL
         AND NEW.first_response_at IS DISTINCT FROM OLD.first_response_at)
     OR (NEW.decided_by IS NOT NULL AND NEW.decided_by <> app_user_id()) THEN
    RAISE EXCEPTION 'this is not for reviewers to change' USING ERRCODE = '42501';
  END IF;
  IF NEW.assignee_id IS DISTINCT FROM OLD.assignee_id AND NOT app_has_role('admin')
     AND NOT (app_has_role('course_lead') AND EXISTS (
       SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
        WHERE e.id = NEW.enrollment_id AND sc.staff_id = app_user_id()
          AND sc.role = 'course_lead')) THEN
    RAISE EXCEPTION 'only the course lead decides who reviews' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER review_items_keep_decisions BEFORE UPDATE ON review_items
  FOR EACH ROW EXECUTE FUNCTION review_items_keep_decisions();

-- As in 0011, and now with what staff may change about somebody else's evidence.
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

ALTER TABLE review_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_items FORCE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments FORCE ROW LEVEL SECURITY;

CREATE POLICY review_items_owner_read ON review_items FOR SELECT
  USING (EXISTS (SELECT 1 FROM enrollments e
                  WHERE e.id = review_items.enrollment_id AND e.user_id = app_user_id()));
CREATE POLICY review_items_owner_insert ON review_items FOR INSERT
  WITH CHECK (first_response_at IS NULL AND decided_at IS NULL AND EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = review_items.artifact_id AND a.owner_id = app_user_id()
       AND a.enrollment_id = review_items.enrollment_id
       AND a.current_version = review_items.version_no));
CREATE POLICY review_items_staff_read ON review_items FOR SELECT
  USING (app_has_role('admin')
    OR (assignee_id = app_user_id() AND (app_has_role('reviewer') OR app_has_role('course_lead')))
    OR EXISTS (
      SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
       WHERE e.id = review_items.enrollment_id
         AND sc.staff_id = app_user_id() AND app_has_role(sc.role)));
CREATE POLICY review_items_staff_update ON review_items FOR UPDATE
  USING (app_has_role('admin')
    OR (assignee_id = app_user_id() AND (app_has_role('reviewer') OR app_has_role('course_lead')))
    OR EXISTS (
      SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
       WHERE e.id = review_items.enrollment_id
         AND sc.staff_id = app_user_id() AND app_has_role(sc.role)));
CREATE POLICY review_items_system ON review_items USING (app_has_role('system'));

-- One review from another cohort opens that item and nothing else (FR-AUTH-011): who the student
-- is and which course it belongs to, but none of their other work.
CREATE POLICY enrollments_assigned_read ON enrollments FOR SELECT
  USING (id = ANY ((SELECT app_assigned_enrollments())::uuid[]));
CREATE POLICY users_assigned_read ON users FOR SELECT
  USING (EXISTS (SELECT 1 FROM enrollments e
                  WHERE e.user_id = users.id
                    AND e.id = ANY ((SELECT app_assigned_enrollments())::uuid[])));
CREATE POLICY artifacts_assigned_read ON artifacts FOR SELECT
  USING (status NOT IN ('uploading', 'quarantined') AND deleted_at IS NULL
    AND id = ANY ((SELECT app_assigned_artifacts())::uuid[]));
-- Whoever may read evidence as staff may decide about it. The trigger above says what.
CREATE POLICY artifacts_staff_decide ON artifacts FOR UPDATE
  USING (status = 'under_review' AND owner_id <> app_user_id() AND app_waits_for_review(id))
  WITH CHECK (status IN ('verified', 'revision_needed'));

CREATE POLICY comments_read ON comments FOR SELECT
  USING (EXISTS (SELECT 1 FROM artifacts a WHERE a.id = comments.artifact_id));
-- Only staff ask for a change.
CREATE POLICY comments_insert ON comments FOR INSERT
  WITH CHECK (author_id = app_user_id() AND state = 'open' AND EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = comments.artifact_id
       AND (a.owner_id <> app_user_id() OR comments.kind = 'comment')));
CREATE POLICY comments_update ON comments FOR UPDATE
  USING (kind = 'revision_prompt'
    AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = comments.artifact_id))
  WITH CHECK (EXISTS (
    SELECT 1 FROM artifacts a
     WHERE a.id = comments.artifact_id
       AND CASE WHEN a.owner_id = app_user_id() THEN state = 'addressed'
                ELSE state = 'resolved' END));

GRANT SELECT, INSERT ON review_items, comments TO studio_app;
GRANT UPDATE (assignee_id, version_no, first_response_at, decided_at, decided_by, decision)
  ON review_items TO studio_app;
GRANT UPDATE (state) ON comments TO studio_app;
GRANT UPDATE (verified_version) ON artifacts TO studio_app;
REVOKE EXECUTE ON FUNCTION
  app_assigned_enrollments, app_assigned_artifacts, app_waits_for_review, staff_names,
  review_staff, review_items_same_reviewer FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app_assigned_enrollments, app_assigned_artifacts, app_waits_for_review, staff_names,
  review_staff TO studio_app;
