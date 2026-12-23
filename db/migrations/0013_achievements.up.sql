-- For the student alone, like the writing weeks: staff have no policy here (FR-ENG-009).
CREATE TABLE achievements (
  user_id uuid NOT NULL REFERENCES users (id),
  code text NOT NULL,
  earned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code)
);
COMMENT ON TABLE achievements IS 'Once earned, kept, even if the work behind it changes later.';

CREATE TABLE celebrations (
  user_id uuid NOT NULL REFERENCES users (id),
  moment text NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, moment)
);
COMMENT ON TABLE celebrations IS
  'What has been celebrated already, such as outcome:<id>, so that it happens once (FR-ENG-003).';

ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE achievements FORCE ROW LEVEL SECURITY;
ALTER TABLE celebrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebrations FORCE ROW LEVEL SECURITY;
CREATE POLICY achievements_owner ON achievements USING (user_id = app_user_id());
CREATE POLICY celebrations_owner ON celebrations USING (user_id = app_user_id());
GRANT SELECT, INSERT ON achievements, celebrations TO studio_app;
