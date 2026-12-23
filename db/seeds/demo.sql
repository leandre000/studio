-- Made-up course content, to try the studio with. Development and the test site only,
-- never production (TDB 4.6). The real content comes from the course leads.
SELECT set_config('app.roles', 'admin', true);

INSERT INTO course_versions (id, course_id, version_no, status, prerequisites, published_at)
SELECT v.id::uuid, c.id, 1, 'published', v.prerequisites::jsonb, now()
  FROM (VALUES
    ('019b0000-0000-7000-8000-000000001101', 'RES 101', '[]'),
    ('019b0000-0000-7000-8000-000000001202', 'RES 202', '["RES 101"]'),
    ('019b0000-0000-7000-8000-000000001606', 'RES 606',
     '["RES 101", "RES 202", "RES 303", "RES 404", "RES 505"]')
  ) AS v (id, code, prerequisites)
  JOIN courses c ON c.code = v.code
ON CONFLICT (course_id, version_no) DO NOTHING;

INSERT INTO modules (id, course_version_id, position, title, word_target, due_at, real_world_lens)
SELECT m.id::uuid, v.id, m.position, m.title, m.word_target,
       date_trunc('day', now()) + m.due_in::interval, m.lens
  FROM (VALUES
    ('019b0000-0000-7000-8000-000000011011', 'RES 101', 1, 'Finding a question', 1500, '14 days', NULL),
    ('019b0000-0000-7000-8000-000000011012', 'RES 101', 2, 'Reading what is known', 2500, '35 days', NULL),
    ('019b0000-0000-7000-8000-000000012021', 'RES 202', 1, 'In the field', 4000, '56 days',
     'Standard Operating Field Protocol, RCIL Fieldwork Manual v4.2, in collaboration with REMA Rwanda'),
    ('019b0000-0000-7000-8000-000000012022', 'RES 202', 2, 'Maps and data sheets', 3000, '77 days', NULL),
    ('019b0000-0000-7000-8000-000000012023', 'RES 202', 3, 'Care and quality', 2000, '98 days', NULL)
  ) AS m (id, code, position, title, word_target, due_in, lens)
  JOIN courses c ON c.code = m.code
  JOIN course_versions v ON v.course_id = c.id AND v.version_no = 1
ON CONFLICT (course_version_id, position) DO NOTHING;

INSERT INTO outcomes (id, module_id, code, title, milestone)
SELECT ('019b0000-0000-7000-8000-0000001' || o.module || right(o.code, 1))::uuid,
       ('019b0000-0000-7000-8000-00000001' || o.module)::uuid, o.code, o.title, o.milestone
  FROM (VALUES
    ('1011', '1.1', 'A question worth asking', 'literature_review'),
    ('1011', '1.2', 'Who needs the answer', 'literature_review'),
    ('1012', '2.1', 'Searching for sources', 'literature_review'),
    ('1012', '2.2', 'Summing up in your own words', 'evidence_synthesis'),
    ('2021', '1.1', 'Choosing the site', 'methodology'),
    ('2021', '1.2', 'Random quadrats', 'methodology'),
    ('2021', '1.3', 'Walking transects', 'methodology'),
    ('2021', '1.4', 'Naming species', 'data_protocols'),
    ('2022', '2.1', 'Plot map', 'data_protocols'),
    ('2022', '2.2', 'Data sheets', 'data_protocols'),
    ('2022', '2.3', 'Sampling error', 'analysis_plan'),
    ('2022', '2.4', 'Field safety', 'data_protocols'),
    ('2023', '3.1', 'Checking your own data', 'analysis_plan'),
    ('2023', '3.2', 'Water quality', 'data_protocols'),
    ('2023', '3.3', 'Asking permission', 'staff_verification'),
    ('2023', '3.4', 'What the data says', 'evidence_synthesis')
  ) AS o (module, code, title, milestone)
ON CONFLICT (module_id, code) DO NOTHING;

UPDATE outcomes o SET description = r.description, rubric = r.rubric::jsonb
  FROM (VALUES
    ('In the field', 'Random quadrats',
     'Place quadrats without bias, and explain how each point was picked',
     '{"rows": [
       {"criterion": "Method can be repeated", "notYet": "Points are placed “at random” with no method",
        "meets": "Names the method and the range used", "further": "Shows the numbers drawn"},
       {"criterion": "Bias is avoided", "notYet": "Easy or dry spots are chosen",
        "meets": "Points are fixed before the trip", "further": "Explains what happens when a point fails"},
       {"criterion": "Evidence is attached", "notYet": "No photo or data",
        "meets": "One photo or data sheet", "further": "Photo, data sheet and field note"}]}'),
    ('Maps and data sheets', 'Plot map', 'Produce a plot map another team could follow',
     '{"rows": [
       {"criterion": "Scale bar and north arrow", "notYet": "One of them is missing",
        "meets": "Both are there", "further": ""},
       {"criterion": "Every plot labelled", "notYet": "Some plots have no label",
        "meets": "Each plot has the label used in the data sheet", "further": ""}]}')
  ) AS r (module, title, description, rubric)
  JOIN modules m ON m.title = r.module
  JOIN course_versions v ON v.id = m.course_version_id AND v.version_no = 1
 WHERE o.module_id = m.id AND o.title = r.title AND o.rubric = '{}';

INSERT INTO cohorts (id, name, starts_on) VALUES
  ('019b0000-0000-7000-8000-000000000c01', 'Demo cohort', '2027-01-11')
ON CONFLICT (id) DO NOTHING;
