CREATE TABLE courses (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  sequence_no int NOT NULL UNIQUE CHECK (sequence_no BETWEEN 1 AND 6),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE course_versions (
  id uuid PRIMARY KEY,
  course_id uuid NOT NULL REFERENCES courses (id),
  version_no int NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'retired')),
  prerequisites jsonb NOT NULL DEFAULT '[]',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, version_no)
);

CREATE TABLE modules (
  id uuid PRIMARY KEY,
  course_version_id uuid NOT NULL REFERENCES course_versions (id),
  position int NOT NULL,
  title text NOT NULL,
  word_target int,
  due_at timestamptz,
  real_world_lens text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_version_id, position)
);

CREATE TABLE outcomes (
  id uuid PRIMARY KEY,
  module_id uuid NOT NULL REFERENCES modules (id),
  code text NOT NULL,
  title text NOT NULL,
  rubric jsonb NOT NULL DEFAULT '{}',
  required boolean NOT NULL DEFAULT true,
  milestone text NOT NULL
    CHECK (milestone IN ('literature_review', 'methodology', 'data_protocols',
                         'analysis_plan', 'evidence_synthesis', 'staff_verification')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (module_id, code)
);

CREATE TABLE cohorts (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  lead_id uuid REFERENCES users (id),
  is_sandbox boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN cohorts.lead_id IS 'Main contact only. Access comes from staff_cohorts.';

CREATE TABLE staff_cohorts (
  staff_id uuid NOT NULL REFERENCES users (id),
  cohort_id uuid NOT NULL REFERENCES cohorts (id),
  role text NOT NULL CHECK (role IN ('reviewer', 'course_lead')),
  assigned_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_id, cohort_id, role)
);
CREATE INDEX staff_cohorts_cohort_id_role_idx ON staff_cohorts (cohort_id, role);

CREATE TABLE enrollments (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  cohort_id uuid NOT NULL REFERENCES cohorts (id),
  course_version_id uuid NOT NULL REFERENCES course_versions (id),
  health text NOT NULL DEFAULT 'on_track'
    CHECK (health IN ('on_track', 'needs_conversation', 'at_risk')),
  health_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, course_version_id)
);
CREATE INDEX enrollments_cohort_id_health_idx ON enrollments (cohort_id, health);

CREATE TRIGGER courses_updated_at BEFORE UPDATE ON courses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER course_versions_updated_at BEFORE UPDATE ON course_versions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER modules_updated_at BEFORE UPDATE ON modules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER outcomes_updated_at BEFORE UPDATE ON outcomes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER cohorts_updated_at BEFORE UPDATE ON cohorts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER enrollments_updated_at BEFORE UPDATE ON enrollments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses FORCE ROW LEVEL SECURITY;
ALTER TABLE course_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE modules FORCE ROW LEVEL SECURITY;
ALTER TABLE outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE outcomes FORCE ROW LEVEL SECURITY;
ALTER TABLE cohorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cohorts FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_cohorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_cohorts FORCE ROW LEVEL SECURITY;
ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollments FORCE ROW LEVEL SECURITY;

-- Course content: everyone signed in reads published and retired versions, since
-- existing students stay on the version they started. Drafts are for staff.
-- Course leads get write access with the course builder in Phase 3.
CREATE POLICY courses_read ON courses FOR SELECT USING (app_user_id() IS NOT NULL);
CREATE POLICY courses_admin ON courses USING (app_has_role('admin'));

CREATE POLICY course_versions_read ON course_versions FOR SELECT
  USING (app_user_id() IS NOT NULL AND (status <> 'draft' OR app_has_role('course_lead')));
CREATE POLICY course_versions_admin ON course_versions USING (app_has_role('admin'));

CREATE POLICY modules_read ON modules FOR SELECT
  USING (EXISTS (SELECT 1 FROM course_versions v WHERE v.id = modules.course_version_id));
CREATE POLICY modules_admin ON modules USING (app_has_role('admin'));

CREATE POLICY outcomes_read ON outcomes FOR SELECT
  USING (EXISTS (SELECT 1 FROM modules m WHERE m.id = outcomes.module_id));
CREATE POLICY outcomes_admin ON outcomes USING (app_has_role('admin'));

-- These policies only look "down" this chain, so they cannot call each other in a
-- loop: users and cohorts read enrollments, enrollments reads staff_cohorts, and
-- staff_cohorts reads nothing.
CREATE POLICY staff_cohorts_self_read ON staff_cohorts FOR SELECT
  USING (staff_id = app_user_id());
CREATE POLICY staff_cohorts_admin ON staff_cohorts USING (app_has_role('admin'));

CREATE POLICY enrollments_self_read ON enrollments FOR SELECT USING (user_id = app_user_id());
CREATE POLICY enrollments_staff_read ON enrollments FOR SELECT
  USING (EXISTS (SELECT 1 FROM staff_cohorts sc
                 WHERE sc.cohort_id = enrollments.cohort_id
                   AND sc.staff_id = app_user_id()
                   AND app_has_role(sc.role)));
CREATE POLICY enrollments_admin ON enrollments USING (app_has_role('admin'));

CREATE POLICY cohorts_student_read ON cohorts FOR SELECT
  USING (EXISTS (SELECT 1 FROM enrollments e
                 WHERE e.cohort_id = cohorts.id AND e.user_id = app_user_id()));
CREATE POLICY cohorts_staff_read ON cohorts FOR SELECT
  USING (EXISTS (SELECT 1 FROM staff_cohorts sc
                 WHERE sc.cohort_id = cohorts.id
                   AND sc.staff_id = app_user_id()
                   AND app_has_role(sc.role)));
CREATE POLICY cohorts_admin ON cohorts USING (app_has_role('admin'));

CREATE POLICY users_staff_read ON users FOR SELECT
  USING (EXISTS (SELECT 1 FROM enrollments e
                 JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
                 WHERE e.user_id = users.id
                   AND sc.staff_id = app_user_id()
                   AND app_has_role(sc.role)));

GRANT SELECT, INSERT, UPDATE ON courses, course_versions, modules, outcomes, cohorts, enrollments
  TO studio_app;
GRANT SELECT, INSERT, DELETE ON staff_cohorts TO studio_app;
