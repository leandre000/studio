-- Runs in every environment and can run again safely (TDB 4.6).
-- The migrator is bound by row-level security too, so it acts as an administrator.
SELECT set_config('app.roles', 'admin', true);

INSERT INTO courses (id, code, title, sequence_no) VALUES
  ('019b0000-0000-7000-8000-000000000101', 'RES 101', 'Research Methods & Applied Writing', 1),
  ('019b0000-0000-7000-8000-000000000202', 'RES 202', 'Field Surveys & Data Methods', 2),
  ('019b0000-0000-7000-8000-000000000303', 'RES 303', 'Quantitative Analysis & R Programming', 3),
  ('019b0000-0000-7000-8000-000000000404', 'RES 404', 'Environmental Policy Briefs & Case Analysis', 4),
  ('019b0000-0000-7000-8000-000000000505', 'RES 505', 'Qualitative Fieldwork & Research Ethics', 5),
  ('019b0000-0000-7000-8000-000000000606', 'RES 606', 'Research Paper & Output Capstone', 6)
ON CONFLICT (code) DO UPDATE SET title = excluded.title, sequence_no = excluded.sequence_no;

-- Defaults only: a value an administrator has changed is left alone.
INSERT INTO settings (key, value) VALUES
  ('ai.capabilities', '{}'),
  ('ai.enabled', 'false'),
  ('audit.ip_retention_days', 'null'),
  ('chat.direct_retention_days', '365'),
  ('chat.enabled', 'false'),
  ('chat.retention_days', '365'),
  ('live.enabled', 'false'),
  ('resources.conversion', '"off"'),
  ('resources.max_mb_staff', '50'),
  ('sla.pause_weekends', 'false')
ON CONFLICT (key) DO NOTHING;
