-- Finished work as a paper, the portfolio, and reports for funders (FR-PUB-001 to 009).

-- A paper is a copy of the work as it was when the student sent it in. What staff approve is
-- therefore what everybody reads, whatever happens to the workbook later.
CREATE TABLE publications (
  id uuid PRIMARY KEY,
  author_id uuid NOT NULL REFERENCES users (id),
  enrollment_id uuid REFERENCES enrollments (id),
  title text NOT NULL CHECK (title <> ''),
  content jsonb NOT NULL,
  status text NOT NULL DEFAULT 'rendering' CHECK (status IN (
    'rendering', 'pending_approval', 'returned', 'approved', 'published', 'checking', 'revoked')),
  change_request text,
  approved_by uuid REFERENCES users (id),
  approved_at timestamptz,
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'link', 'portfolio')),
  consent_at timestamptz,
  published_at timestamptz,
  share_token_hash bytea UNIQUE,
  share_token_enc bytea,
  keep_anonymised_copy boolean NOT NULL DEFAULT false,
  anonymised_copy_consent_at timestamptz,
  anonymised_at timestamptz,
  pdf_key text,
  -- When to make the PDF, or to try again. Empty once it is made.
  render_at timestamptz DEFAULT now(),
  render_attempts int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT keep_anonymised_copy OR anonymised_copy_consent_at IS NOT NULL),
  CHECK (enrollment_id IS NOT NULL OR anonymised_at IS NOT NULL),
  CHECK ((status = 'returned') = (change_request IS NOT NULL)),
  CHECK (status NOT IN ('approved', 'published', 'checking') OR approved_by IS NOT NULL),
  -- What is public was approved, agreed to, and has a link. Nothing else has one.
  CHECK (CASE WHEN status IN ('published', 'checking')
              THEN visibility <> 'private' AND consent_at IS NOT NULL
                   AND published_at IS NOT NULL AND share_token_hash IS NOT NULL
              ELSE visibility = 'private' AND share_token_hash IS NULL
                   AND share_token_enc IS NULL END)
);
COMMENT ON COLUMN publications.status IS
  'checking: the author was erased and chose a copy without their name. An administrator reads it before it is public again.';
COMMENT ON COLUMN publications.share_token_enc IS
  'Encrypted, so that the author can copy the link again. Links are looked up by their hash.';
COMMENT ON COLUMN publications.published_at IS 'The first time it was public.';
-- One paper for each course at a time. A new one starts after the old one is taken back.
CREATE UNIQUE INDEX publications_enrollment_id_idx ON publications (enrollment_id)
  WHERE status <> 'revoked';
CREATE INDEX publications_author_id_idx ON publications (author_id);
CREATE INDEX publications_status_idx ON publications (status, created_at);
CREATE INDEX publications_render_at_idx ON publications (render_at) WHERE render_at IS NOT NULL;

CREATE TABLE portfolios (
  id uuid PRIMARY KEY,
  student_id uuid NOT NULL UNIQUE REFERENCES users (id),
  slug text NOT NULL UNIQUE,
  share_token_hash bytea UNIQUE,
  share_token_enc bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((share_token_hash IS NULL) = (share_token_enc IS NULL))
);
COMMENT ON COLUMN portfolios.slug IS 'Random words, never the name.';
COMMENT ON COLUMN portfolios.share_token_hash IS 'Empty while nobody can open it.';

CREATE TABLE portfolio_items (
  portfolio_id uuid NOT NULL REFERENCES portfolios (id) ON DELETE CASCADE,
  artifact_id uuid NOT NULL REFERENCES artifacts (id),
  consent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (portfolio_id, artifact_id)
);
CREATE INDEX portfolio_items_artifact_id_idx ON portfolio_items (artifact_id);

-- Totals only: no names of students, and nothing they wrote.
CREATE TABLE reports (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  cohort_id uuid REFERENCES cohorts (id),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  created_by uuid NOT NULL REFERENCES users (id),
  pdf_key text NOT NULL,
  csv_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN reports.cohort_id IS 'Empty for all cohorts together, which only administrators may ask for.';
CREATE INDEX reports_cohort_id_idx ON reports (cohort_id);
CREATE INDEX reports_created_at_idx ON reports (created_at);

CREATE TABLE report_releases (
  report_id uuid NOT NULL REFERENCES reports (id),
  funder_id uuid NOT NULL REFERENCES users (id),
  released_by uuid NOT NULL REFERENCES users (id),
  released_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (report_id, funder_id)
);
CREATE INDEX report_releases_funder_id_idx ON report_releases (funder_id);

CREATE TRIGGER publications_updated_at BEFORE UPDATE ON publications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER portfolios_updated_at BEFORE UPDATE ON portfolios
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- What somebody agreed to, each time: for each paper, each artifact, and the copy without a name
-- (NFR-CMP-003).
ALTER TABLE consents ADD COLUMN about_id uuid;
COMMENT ON COLUMN consents.about_id IS 'The paper or the artifact. Empty for the privacy notice.';
ALTER TABLE consents DROP CONSTRAINT consents_kind_check;
ALTER TABLE consents ADD CONSTRAINT consents_kind_check CHECK (
  CASE WHEN kind = 'privacy_notice' THEN about_id IS NULL
       ELSE about_id IS NOT NULL AND kind IN (
         'paper_link', 'paper_portfolio', 'anonymised_copy', 'show_artifact') END);
ALTER TABLE consents DROP CONSTRAINT consents_user_id_kind_document_version_key;
CREATE UNIQUE INDEX consents_document_idx ON consents (user_id, kind, document_version)
  WHERE about_id IS NULL;

ALTER TABLE publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE publications FORCE ROW LEVEL SECURITY;
ALTER TABLE portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE portfolios FORCE ROW LEVEL SECURITY;
ALTER TABLE portfolio_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE portfolio_items FORCE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports FORCE ROW LEVEL SECURITY;
ALTER TABLE report_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_releases FORCE ROW LEVEL SECURITY;

-- Policies cannot compare a row with what it was, so this does. The text never changes. Staff
-- approve, and only the author makes something public (FR-PUB-003, NFR-CMP-003).
CREATE FUNCTION publications_keep_decisions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE step text := OLD.status || ' ' || NEW.status;
BEGIN
  IF app_user_id() IS NULL THEN
    RETURN NEW;
  END IF;
  IF (NEW.author_id, NEW.enrollment_id, NEW.title, NEW.content, NEW.anonymised_at)
     IS DISTINCT FROM
     (OLD.author_id, OLD.enrollment_id, OLD.title, OLD.content, OLD.anonymised_at) THEN
    RAISE EXCEPTION 'a paper stays as it was sent in' USING ERRCODE = '42501';
  END IF;
  IF OLD.author_id = app_user_id() THEN
    IF (NEW.approved_by, NEW.approved_at, NEW.change_request)
       IS DISTINCT FROM (OLD.approved_by, OLD.approved_at,
                         CASE WHEN NEW.status = 'returned' THEN OLD.change_request END)
       OR NOT (NEW.status = 'revoked' OR step IN (
         'approved approved', 'approved published', 'published published', 'published approved'))
    THEN
      RAISE EXCEPTION 'staff approve a paper, not its author' USING ERRCODE = '42501';
    END IF;
  ELSIF (NEW.visibility, NEW.consent_at, NEW.share_token_hash, NEW.keep_anonymised_copy)
        IS DISTINCT FROM
        (OLD.visibility, OLD.consent_at, OLD.share_token_hash, OLD.keep_anonymised_copy)
        AND NEW.status <> 'revoked'
     OR NOT (step IN ('pending_approval approved', 'pending_approval returned')
          OR (app_has_role('admin') AND (NEW.status = 'revoked' OR step = 'checking published')))
     OR (NEW.approved_by IS DISTINCT FROM OLD.approved_by AND NEW.approved_by <> app_user_id())
  THEN
    RAISE EXCEPTION 'only the author decides who can read a paper' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER publications_keep_decisions BEFORE UPDATE ON publications
  FOR EACH ROW EXECUTE FUNCTION publications_keep_decisions();

CREATE POLICY publications_owner_read ON publications FOR SELECT
  USING (author_id = app_user_id());
CREATE POLICY publications_owner_insert ON publications FOR INSERT
  WITH CHECK (author_id = app_user_id() AND status = 'rendering' AND approved_by IS NULL
    AND EXISTS (SELECT 1 FROM enrollments e
                 WHERE e.id = publications.enrollment_id AND e.user_id = app_user_id()));
CREATE POLICY publications_owner_update ON publications FOR UPDATE
  USING (author_id = app_user_id());
-- Reviewers have no part in this, unless they are also a course lead of the cohort.
CREATE POLICY publications_staff ON publications FOR SELECT
  USING (app_has_role('admin') OR (app_has_role('course_lead') AND EXISTS (
    SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
     WHERE e.id = publications.enrollment_id
       AND sc.staff_id = app_user_id() AND sc.role = 'course_lead')));
CREATE POLICY publications_staff_decide ON publications FOR UPDATE
  USING (app_has_role('admin') OR (app_has_role('course_lead') AND EXISTS (
    SELECT 1 FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
     WHERE e.id = publications.enrollment_id
       AND sc.staff_id = app_user_id() AND sc.role = 'course_lead')));
-- The job that makes the PDF, and public pages.
CREATE POLICY publications_system ON publications USING (app_has_role('system'));

CREATE POLICY portfolios_owner ON portfolios USING (student_id = app_user_id());
CREATE POLICY portfolios_admin_read ON portfolios FOR SELECT USING (app_has_role('admin'));
CREATE POLICY portfolios_system_read ON portfolios FOR SELECT USING (app_has_role('system'));
CREATE POLICY portfolio_items_read ON portfolio_items FOR SELECT
  USING (EXISTS (SELECT 1 FROM portfolios p WHERE p.id = portfolio_items.portfolio_id));
-- Only verified evidence of one's own.
CREATE POLICY portfolio_items_owner_insert ON portfolio_items FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM portfolios p
                       WHERE p.id = portfolio_items.portfolio_id AND p.student_id = app_user_id())
    AND EXISTS (SELECT 1 FROM artifacts a
                 WHERE a.id = portfolio_items.artifact_id AND a.owner_id = app_user_id()
                   AND a.verified_version IS NOT NULL));
CREATE POLICY portfolio_items_owner_delete ON portfolio_items FOR DELETE
  USING (EXISTS (SELECT 1 FROM portfolios p
                  WHERE p.id = portfolio_items.portfolio_id AND p.student_id = app_user_id()));

-- This one reads nothing else, so that the one below can read it.
CREATE POLICY report_releases_admin ON report_releases USING (app_has_role('admin'));
CREATE POLICY report_releases_funder ON report_releases FOR SELECT
  USING (app_has_role('funder') AND funder_id = app_user_id() AND revoked_at IS NULL);
CREATE POLICY reports_admin ON reports USING (app_has_role('admin'));
CREATE POLICY reports_lead_read ON reports FOR SELECT
  USING (app_has_role('course_lead') AND EXISTS (
    SELECT 1 FROM staff_cohorts sc WHERE sc.cohort_id = reports.cohort_id
       AND sc.staff_id = app_user_id() AND sc.role = 'course_lead'));
CREATE POLICY reports_lead_insert ON reports FOR INSERT
  WITH CHECK (created_by = app_user_id() AND app_has_role('course_lead') AND EXISTS (
    SELECT 1 FROM staff_cohorts sc WHERE sc.cohort_id = reports.cohort_id
       AND sc.staff_id = app_user_id() AND sc.role = 'course_lead'));
CREATE POLICY reports_funder_read ON reports FOR SELECT
  USING (app_has_role('funder') AND EXISTS (
    SELECT 1 FROM report_releases r WHERE r.report_id = reports.id));

-- What public pages and the totals for funders are made of. They read as `system`, and the
-- service decides what leaves (FR-PUB-005, FR-PUB-008).
CREATE POLICY courses_system_read ON courses FOR SELECT USING (app_has_role('system'));
CREATE POLICY course_versions_system_read ON course_versions FOR SELECT
  USING (app_has_role('system'));
CREATE POLICY cohorts_system_read ON cohorts FOR SELECT USING (app_has_role('system'));
CREATE POLICY enrollments_system_read ON enrollments FOR SELECT USING (app_has_role('system'));

GRANT SELECT, INSERT, UPDATE ON publications, portfolios TO studio_app;
GRANT SELECT, INSERT, DELETE ON portfolio_items TO studio_app;
GRANT SELECT, INSERT ON reports TO studio_app;
GRANT SELECT, INSERT, UPDATE ON report_releases TO studio_app;
-- A PDF that was made again leaves the old one behind.
GRANT INSERT ON files_to_remove TO studio_app;

-- News about papers.
ALTER TABLE notifications ADD COLUMN publication_id uuid REFERENCES publications (id);
CREATE INDEX notifications_publication_id_idx ON notifications (publication_id);
ALTER TABLE notifications DROP CONSTRAINT notifications_about_one_thing;
ALTER TABLE notifications ADD CONSTRAINT notifications_about_one_thing
  CHECK (num_nonnulls(artifact_id, section_id, publication_id) = 1);
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'evidence_verified', 'revision_requested', 'new_feedback', 'review_assigned', 'review_due',
  'paper_waiting', 'paper_approved', 'paper_returned', 'paper_removed'));
CREATE POLICY notifications_paper_append ON notifications FOR INSERT
  WITH CHECK (read_at IS NULL AND user_id <> app_user_id()
    AND EXISTS (SELECT 1 FROM publications p WHERE p.id = notifications.publication_id));

CREATE OR REPLACE FUNCTION wants_email(person uuid, about text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    (SELECT CASE WHEN about IN ('review_assigned', 'review_due', 'paper_waiting')
                 THEN reviews_email ELSE feedback_email END
       FROM notification_prefs WHERE user_id = person), true)
$$;

-- Who may approve a paper: the course leads of the cohort, or else the administrators.
CREATE FUNCTION paper_approvers(enrollment uuid) RETURNS TABLE (person uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH staff AS (
    SELECT r.user_id, r.role, sc.cohort_id IS NOT NULL AS leads
      FROM user_roles r
      JOIN users u ON u.id = r.user_id AND u.status = 'active' AND u.deleted_at IS NULL
      LEFT JOIN (SELECT s.staff_id, s.cohort_id
                   FROM staff_cohorts s JOIN enrollments e ON e.cohort_id = s.cohort_id
                  WHERE e.id = enrollment AND s.role = 'course_lead') sc
        ON sc.staff_id = r.user_id AND r.role = 'course_lead'
     WHERE app_has_role('system') AND r.role IN ('course_lead', 'admin'))
  SELECT DISTINCT user_id FROM staff
   WHERE leads OR (role = 'admin' AND NOT EXISTS (SELECT 1 FROM staff WHERE leads))
$$;

-- For the two functions that see everything about a person (0024).
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['publications', 'portfolios', 'portfolio_items', 'report_releases']
  LOOP
    EXECUTE format('CREATE POLICY %I ON %I TO CURRENT_USER
                      USING (current_setting(''app.whole_person'', true) = ''on'')',
                   name || '_whole_person', name);
  END LOOP;
END $$;

-- Before the rest of a person is erased: takes their portfolio and papers offline at once. A
-- paper stays only if they chose that when it was published, without their name, and an
-- administrator reads it before it is public again (FR-PUB-009, TDB 5.7).
CREATE FUNCTION erase_published(person uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me text := current_setting('app.user_id', true);
BEGIN
  IF NOT app_has_role('admin') OR person IS NOT DISTINCT FROM app_user_id() THEN
    RAISE EXCEPTION 'only another administrator erases an account' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);
  DELETE FROM portfolios WHERE student_id = person;
  DELETE FROM report_releases WHERE funder_id = person;
  DELETE FROM notifications n USING publications p
   WHERE p.id = n.publication_id AND p.author_id = person;
  -- The PDF has their name in it, also where the paper stays.
  INSERT INTO files_to_remove (storage_key)
  SELECT pdf_key FROM publications WHERE author_id = person AND pdf_key IS NOT NULL
  ON CONFLICT DO NOTHING;
  DELETE FROM publications
   WHERE author_id = person AND NOT (status = 'published' AND keep_anonymised_copy);
  -- The trigger is about people who are signed in, and this is not for them to do.
  PERFORM set_config('app.user_id', '', true);
  UPDATE publications
     SET status = 'checking', enrollment_id = NULL, anonymised_at = now(), pdf_key = NULL,
         render_at = now(), render_attempts = 0
   WHERE author_id = person;
  -- Papers of others that name this person as the one who verified something.
  UPDATE publications SET render_at = now(), render_attempts = 0
   WHERE content @> jsonb_build_object('evidence', jsonb_build_array(
           jsonb_build_object('verifiedBy', person)));
  PERFORM set_config('app.user_id', me, true);
  PERFORM set_config('app.whole_person', '', true);
END $$;

REVOKE EXECUTE ON FUNCTION paper_approvers, erase_published FROM PUBLIC;
GRANT EXECUTE ON FUNCTION paper_approvers, erase_published TO studio_app;
