-- Pulse: good news from the cohort, once its course lead and the student have both said yes
-- (FR-ENG-005). It names an outcome, never the evidence, and nobody is ranked.
ALTER TABLE cohorts ADD COLUMN pulse_open boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN cohorts.pulse_open IS 'The course lead lets students of this cohort use Pulse.';

ALTER TABLE user_prefs ADD COLUMN pulse_since timestamptz;
COMMENT ON COLUMN user_prefs.pulse_since IS
  'When they last said yes. What was verified before that day is not shown to others.';
CREATE FUNCTION user_prefs_pulse_since() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.pulse_opt_in THEN
    NEW.pulse_since := NULL;
  ELSIF NEW.pulse_since IS NULL THEN
    NEW.pulse_since := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER user_prefs_pulse_since BEFORE INSERT OR UPDATE ON user_prefs
  FOR EACH ROW EXECUTE FUNCTION user_prefs_pulse_since();

CREATE TABLE pulse_cheers (
  enrollment_id uuid NOT NULL REFERENCES enrollments (id) ON DELETE CASCADE,
  outcome_id uuid NOT NULL REFERENCES outcomes (id) ON DELETE CASCADE,
  -- Everybody who can cheer has chosen something, so has a row there. It goes when they are erased.
  cheerer_id uuid NOT NULL REFERENCES user_prefs (user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (enrollment_id, outcome_id, cheerer_id)
);
CREATE INDEX pulse_cheers_outcome_id_idx ON pulse_cheers (outcome_id);
CREATE INDEX pulse_cheers_cheerer_id_idx ON pulse_cheers (cheerer_id);
ALTER TABLE pulse_cheers ENABLE ROW LEVEL SECURITY;
ALTER TABLE pulse_cheers FORCE ROW LEVEL SECURITY;
CREATE POLICY pulse_cheers_whole_person ON pulse_cheers TO CURRENT_USER
  USING (current_setting('app.whole_person', true) = 'on');
-- The API reaches this table only through the functions below.

-- Verified outcomes of the last 30 days, of everybody in the caller's cohorts who said yes.
CREATE FUNCTION pulse_wins() RETURNS TABLE (
  enrollment_id uuid, outcome_id uuid, first_name text, course text, outcome text,
  verified_at timestamptz, is_mine boolean, cheers int, is_cheered boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE me CONSTANT uuid := app_user_id();
BEGIN
  IF NOT app_has_role('student') THEN
    RETURN;
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);
  RETURN QUERY
    WITH won AS (
      SELECT e.id AS enrollment_id, l.outcome_id, e.user_id, min(i.decided_at) AS verified_at
        FROM enrollments e
        JOIN cohorts h ON h.id = e.cohort_id AND h.pulse_open
        JOIN artifacts a ON a.enrollment_id = e.id AND a.deleted_at IS NULL
                        AND a.verified_version IS NOT NULL
        JOIN review_items i ON i.artifact_id = a.id AND i.decision = 'verified'
        JOIN evidence_links l ON l.artifact_id = a.id
       WHERE h.id IN (SELECT cohort_id FROM enrollments WHERE user_id = me)
         AND EXISTS (SELECT 1 FROM user_prefs WHERE user_id = me AND pulse_opt_in)
       GROUP BY e.id, l.outcome_id, e.user_id
    )
    SELECT w.enrollment_id, w.outcome_id, split_part(btrim(u.full_name), ' ', 1), c.title, o.title,
           w.verified_at, w.user_id = me,
           (SELECT count(*)::int FROM pulse_cheers p
             WHERE p.enrollment_id = w.enrollment_id AND p.outcome_id = w.outcome_id),
           EXISTS (SELECT 1 FROM pulse_cheers p
                    WHERE p.enrollment_id = w.enrollment_id AND p.outcome_id = w.outcome_id
                      AND p.cheerer_id = me)
      FROM won w
      JOIN users u ON u.id = w.user_id AND u.status = 'active' AND u.deleted_at IS NULL
      JOIN user_prefs s ON s.user_id = w.user_id AND s.pulse_opt_in
      JOIN outcomes o ON o.id = w.outcome_id
      JOIN modules m ON m.id = o.module_id
      JOIN course_versions v ON v.id = m.course_version_id
      JOIN courses c ON c.id = v.course_id
     WHERE w.verified_at >= greatest(s.pulse_since, now() - interval '30 days')
     ORDER BY w.verified_at DESC, w.outcome_id
     LIMIT 50;
  PERFORM set_config('app.whole_person', '', true);
END $$;

-- False when there is no such news for this person, or it is their own.
CREATE FUNCTION pulse_cheer(whose uuid, which uuid, wanted boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pulse_wins() w
                  WHERE w.enrollment_id = whose AND w.outcome_id = which AND NOT w.is_mine) THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);
  IF wanted THEN
    INSERT INTO pulse_cheers (enrollment_id, outcome_id, cheerer_id)
    VALUES (whose, which, app_user_id()) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM pulse_cheers p
     WHERE p.enrollment_id = whose AND p.outcome_id = which AND p.cheerer_id = app_user_id();
  END IF;
  PERFORM set_config('app.whole_person', '', true);
  RETURN true;
END $$;

-- Course leads change this one thing about a cohort, and nothing else. Null: not theirs.
CREATE FUNCTION open_pulse(cohort uuid, opened boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE changed boolean;
BEGIN
  IF NOT (app_has_role('admin') OR (app_has_role('course_lead') AND EXISTS (
            SELECT 1 FROM staff_cohorts
             WHERE cohort_id = cohort AND staff_id = app_user_id() AND role = 'course_lead'))) THEN
    RETURN NULL;
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);
  UPDATE cohorts h SET pulse_open = opened FROM cohorts b
   WHERE h.id = cohort AND b.id = h.id RETURNING b.pulse_open <> opened INTO changed;
  PERFORM set_config('app.whole_person', '', true);
  RETURN changed;
END $$;

-- For the copy of everything about a person.
CREATE FUNCTION export_cheers(person uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE given jsonb;
BEGIN
  IF NOT app_has_role('admin') THEN
    RAISE EXCEPTION 'only administrators export data' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);
  given := (SELECT coalesce(jsonb_agg(jsonb_build_object('outcome', o.title, 'at', p.created_at)
                                      ORDER BY p.created_at), '[]')
              FROM pulse_cheers p JOIN outcomes o ON o.id = p.outcome_id
             WHERE p.cheerer_id = person);
  PERFORM set_config('app.whole_person', '', true);
  RETURN given;
END $$;

REVOKE EXECUTE ON FUNCTION pulse_wins, pulse_cheer, open_pulse, export_cheers FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pulse_wins, pulse_cheer, open_pulse, export_cheers TO studio_app;
