-- The weekly writing ring (FR-ENG-001). For the student alone: staff have no policy here, and
-- nothing about cohorts may read it (FR-ENG-009).
ALTER TABLE user_prefs ADD COLUMN weekly_goal_words int NOT NULL DEFAULT 1000
  CHECK (weekly_goal_words BETWEEN 100 AND 20000);

CREATE TABLE engagement_weeks (
  user_id uuid NOT NULL REFERENCES users (id),
  week_start date NOT NULL CHECK (extract(isodow FROM week_start) = 1),
  words int NOT NULL DEFAULT 0 CHECK (words >= 0),
  sessions int NOT NULL DEFAULT 0,
  session_seconds int NOT NULL DEFAULT 0,
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_start)
);
COMMENT ON COLUMN engagement_weeks.week_start IS 'A Monday, in Rwanda''s time.';
COMMENT ON COLUMN engagement_weeks.sessions IS
  'Sessions of at least 10 minutes of writing. A break of 30 minutes starts a new one.';
COMMENT ON COLUMN engagement_weeks.session_seconds IS 'Time written in the session going on.';

CREATE TRIGGER engagement_weeks_updated_at BEFORE UPDATE ON engagement_weeks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE engagement_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement_weeks FORCE ROW LEVEL SECURITY;
CREATE POLICY engagement_weeks_owner ON engagement_weeks USING (user_id = app_user_id());
GRANT SELECT, INSERT, UPDATE ON engagement_weeks TO studio_app;
