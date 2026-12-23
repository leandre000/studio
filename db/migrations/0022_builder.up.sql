-- Course leads and administrators write the courses themselves (FR-ADM-001). They only ever
-- change a draft. Publishing it makes the next version, and students stay on theirs (FR-ADM-002).

ALTER TABLE course_versions ADD COLUMN revision int NOT NULL DEFAULT 0;
COMMENT ON COLUMN course_versions.revision IS
  'Goes up with every save, so that two people cannot undo each other''s work without noticing.';
CREATE UNIQUE INDEX course_versions_one_draft ON course_versions (course_id)
  WHERE status = 'draft';

ALTER TABLE outcomes ADD COLUMN description text NOT NULL DEFAULT '';
COMMENT ON COLUMN outcomes.description IS 'What the student will be able to do.';

ALTER TABLE modules ADD COLUMN based_on uuid REFERENCES modules (id);
CREATE INDEX modules_based_on_idx ON modules (based_on);
COMMENT ON COLUMN modules.based_on IS
  'The module this one was copied from. Its teaching files come along when this is published.';

-- For the functions below, which run as the owner of the tables.
CREATE POLICY course_versions_inner ON course_versions FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY modules_inner ON modules FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY teaching_resources_inner ON teaching_resources TO CURRENT_USER USING (true);

-- A course lead's own courses are those that students of their cohorts take.
CREATE FUNCTION app_edits_course(course uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT app_has_role('admin') OR (app_has_role('course_lead') AND EXISTS (
    SELECT 1 FROM course_versions v
      JOIN enrollments e ON e.course_version_id = v.id
      JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
     WHERE v.course_id = course AND sc.staff_id = app_user_id() AND sc.role = 'course_lead'))
$$;

-- How many students each version has, for everyone who builds courses. No names.
CREATE FUNCTION course_version_students() RETURNS TABLE (course_version_id uuid, students int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT e.course_version_id, count(*)::int FROM enrollments e
   WHERE app_has_role('admin') OR app_has_role('course_lead')
   GROUP BY e.course_version_id
$$;

-- The files of the version before. Both share what is stored, and taking one away leaves the other.
CREATE FUNCTION carry_teaching_files(version uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO teaching_resources
         (id, uploader_id, module_id, title, kind, file_name, file_type, size_bytes,
          storage_key, sha256, state, scanned_at)
  SELECT gen_random_uuid(), r.uploader_id, m.id, r.title, r.kind, r.file_name, r.file_type, r.size_bytes,
         r.storage_key, r.sha256, r.state, r.scanned_at
    FROM course_versions v
    JOIN modules m ON m.course_version_id = v.id
    JOIN teaching_resources r ON r.module_id = m.based_on
   WHERE v.id = version AND v.status = 'draft' AND app_edits_course(v.course_id)
     AND r.state = 'ready' AND r.deleted_at IS NULL
   ORDER BY r.created_at
$$;

-- What students work with never changes under them, whoever asks. Without a person, this is
-- a seed or a migration.
CREATE FUNCTION course_versions_keep() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_user_id() IS NULL OR OLD.status = 'draft' THEN
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'published' AND NEW.status = 'retired'
     AND NEW.course_id = OLD.course_id AND NEW.version_no = OLD.version_no
     AND NEW.prerequisites = OLD.prerequisites THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'only a draft can be changed' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER course_versions_keep BEFORE UPDATE OR DELETE ON course_versions
  FOR EACH ROW EXECUTE FUNCTION course_versions_keep();

CREATE FUNCTION modules_keep() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  version uuid := CASE TG_OP WHEN 'INSERT' THEN NEW.course_version_id ELSE OLD.course_version_id END;
BEGIN
  IF app_user_id() IS NOT NULL AND (
    NOT EXISTS (SELECT 1 FROM course_versions v WHERE v.id = version AND v.status = 'draft')
    OR (TG_OP = 'UPDATE' AND NEW.course_version_id <> OLD.course_version_id)) THEN
    RAISE EXCEPTION 'only a draft can be changed' USING ERRCODE = '42501';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER modules_keep BEFORE INSERT OR UPDATE OR DELETE ON modules
  FOR EACH ROW EXECUTE FUNCTION modules_keep();

CREATE FUNCTION outcomes_keep() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  module uuid := CASE TG_OP WHEN 'INSERT' THEN NEW.module_id ELSE OLD.module_id END;
BEGIN
  IF app_user_id() IS NOT NULL AND (
    NOT EXISTS (SELECT 1 FROM modules m JOIN course_versions v ON v.id = m.course_version_id
                 WHERE m.id = module AND v.status = 'draft')
    OR (TG_OP = 'UPDATE' AND NEW.module_id <> OLD.module_id)) THEN
    RAISE EXCEPTION 'only a draft can be changed' USING ERRCODE = '42501';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER outcomes_keep BEFORE INSERT OR UPDATE OR DELETE ON outcomes
  FOR EACH ROW EXECUTE FUNCTION outcomes_keep();

CREATE POLICY course_versions_lead_insert ON course_versions FOR INSERT
  WITH CHECK (status = 'draft' AND app_edits_course(course_id));
CREATE POLICY course_versions_lead_update ON course_versions FOR UPDATE
  USING (app_edits_course(course_id));
CREATE POLICY course_versions_lead_delete ON course_versions FOR DELETE
  USING (app_edits_course(course_id));
CREATE POLICY modules_lead ON modules
  USING (EXISTS (SELECT 1 FROM course_versions v
                  WHERE v.id = modules.course_version_id AND app_has_role('course_lead')
                    AND app_edits_course(v.course_id)));
CREATE POLICY outcomes_lead ON outcomes
  USING (EXISTS (SELECT 1 FROM modules m JOIN course_versions v ON v.id = m.course_version_id
                  WHERE m.id = outcomes.module_id AND app_has_role('course_lead')
                    AND app_edits_course(v.course_id)));

GRANT DELETE ON course_versions, modules, outcomes TO studio_app;
