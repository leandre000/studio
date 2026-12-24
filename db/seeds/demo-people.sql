-- Made-up people in the demo cohort, with evidence at every stage, to try the review queue with.
-- For development and the test site only, never production (TDB 4.6). Nobody can sign in as them,
-- and no email goes to their addresses. Their evidence has previews, but no files behind it.
SELECT set_config('app.roles', 'admin,system', true);

DO $$
DECLARE
  cohort CONSTANT uuid := '019b0000-0000-7000-8000-000000000c01';
  staff CONSTANT text[] := ARRAY['Claudine Mukamana', 'Jean Habimana', 'Solange Uwera',
                                 'Emmanuel Nsengimana'];
  students CONSTANT text[] := ARRAY[
    'Eric Ndayisaba', 'Aline Uwase', 'Patrick Mugabo', 'Diane Keza', 'Thierry Bizimana',
    'Grace Ingabire', 'Olivier Hakizimana', 'Chantal Umutoni', 'Fabrice Niyonzima',
    'Josiane Mukeshimana', 'Yves Rukundo', 'Clarisse Iradukunda', 'Kevin Shema',
    'Sandrine Uwimana', 'Didier Nkurunziza', 'Esther Nyirahabimana', 'Alain Tuyishime',
    'Vestine Mutesi', 'Innocent Gasana', 'Liliane Umuhoza', 'Moses Karangwa'];
  -- What each student sent for review, in turn.
  works CONSTANT jsonb := '[
    {"code": "2.1", "title": "Plot map", "file": "plot-map.csv", "note": "I measured A-03 again.",
     "header": ["plot", "x", "y"], "rows": [["A-01", "4", "12"], ["A-02", "9", "15"], ["A-03", "15", "17"]]},
    {"code": "2.2", "title": "Data sheets", "file": "data-sheets.csv", "note": "",
     "header": ["plot", "species", "count"], "rows": [["A-01", "Papyrus", "14"], ["A-02", "Sedge", "6"], ["A-03", "Papyrus", "9"]]},
    {"code": "1.4", "title": "Species list", "file": "species.csv", "note": "Is the third name right?",
     "header": ["code", "name"], "rows": [["P1", "Cyperus papyrus"], ["P2", "Typha domingensis"], ["P3", "Miscanthus"]]},
    {"code": "1.2", "title": "Quadrat counts", "file": "quadrats.csv", "note": "Two plots were under water.",
     "header": ["quadrat", "stems"], "rows": [["Q1", "31"], ["Q2", "18"], ["Q3", "25"]]}]';
  -- Hours since the first fourteen students sent theirs.
  waiting CONSTANT numeric[] := ARRAY[22.7, 19.4, 15, 21, 8, 3, 26, 1, 12, 5, 17, 2, 10, 6.5];
  version_id uuid;
  person uuid;
  reviewer uuid;
  artifact uuid;
  work jsonb;
  state text;
  sent_at timestamptz;
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE id = '019b0000-0000-7000-8000-00000000d001') THEN
    RETURN;
  END IF;
  UPDATE cohorts SET pulse_open = true WHERE id = cohort;
  SELECT v.id INTO version_id FROM course_versions v JOIN courses c ON c.id = v.course_id
   WHERE c.code = 'RES 202' AND v.version_no = 1;

  FOR n IN 1..cardinality(staff) LOOP
    person := ('019b0000-0000-7000-8000-00000000e' || lpad(n::text, 3, '0'))::uuid;
    INSERT INTO users (id, email, full_name, status)
    VALUES (person, format('staff%s@demo.invalid', n), staff[n], 'active');
    INSERT INTO user_roles (user_id, role) VALUES (person, 'reviewer');
    INSERT INTO staff_cohorts (staff_id, cohort_id, role) VALUES (person, cohort, 'reviewer');
  END LOOP;

  FOR n IN 1..cardinality(students) LOOP
    person := ('019b0000-0000-7000-8000-00000000d' || lpad(n::text, 3, '0'))::uuid;
    reviewer := ('019b0000-0000-7000-8000-00000000e' || lpad((n % 4 + 1)::text, 3, '0'))::uuid;
    PERFORM set_config('app.user_id', person::text, true);
    INSERT INTO users (id, email, full_name, status)
    VALUES (person, format('student%s@demo.invalid', n), students[n], 'active');
    INSERT INTO user_roles (user_id, role) VALUES (person, 'student');
    INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
    VALUES (person, person, cohort, version_id);
    INSERT INTO user_prefs (user_id, pulse_opt_in, pulse_since)
    VALUES (person, true, now() - interval '30 days');

    -- One piece of evidence each: 14 wait, 4 are verified, and 3 need a change.
    artifact := person;
    work := works -> (n % 4);
    state := CASE WHEN n <= 14 THEN 'under_review' WHEN n <= 18 THEN 'verified'
                  ELSE 'revision_needed' END;
    sent_at := now() - make_interval(
      secs => 3600 * CASE WHEN n <= 14 THEN waiting[n] ELSE 24 * (n - 10) END::float);
    INSERT INTO artifacts (id, owner_id, enrollment_id, title, status, verified_version,
                           captured_on, created_at)
    VALUES (artifact, person, person, work ->> 'title', state,
            CASE WHEN state = 'verified' THEN 1 END, sent_at::date, sent_at);
    INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                   storage_key, state, sha256, preview, created_at)
    VALUES (artifact, artifact, 1, work ->> 'file', 'csv', 1200, 'demo/' || artifact, 'ready', '',
            jsonb_build_object('kind', 'table', 'header', work -> 'header', 'rows', work -> 'rows',
                               'rowCount', 24, 'columnCount', jsonb_array_length(work -> 'header')),
            sent_at);
    INSERT INTO evidence_links (artifact_id, outcome_id)
    SELECT artifact, o.id FROM outcomes o JOIN modules m ON m.id = o.module_id
     WHERE m.course_version_id = version_id AND o.code = work ->> 'code';

    -- Whoever answered last.
    IF state <> 'under_review' THEN
      PERFORM set_config('app.user_id', reviewer::text, true);
      INSERT INTO comments (id, artifact_id, author_id, kind, body, created_at)
      VALUES (artifact, artifact, reviewer,
              CASE state WHEN 'verified' THEN 'comment' ELSE 'revision_prompt' END,
              CASE state WHEN 'verified' THEN 'Clear and complete. Well done.'
                         ELSE 'Say on which day each row was measured.' END,
              sent_at + interval '9 hours');
    END IF;
    -- Signed in as nobody, because students and reviewers cannot choose who reviews.
    PERFORM set_config('app.user_id', '', true);
    INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, note, assignee_id,
                              submitted_at, first_response_at, decided_at, decided_by, decision)
    VALUES (artifact, person, artifact, 1, work ->> 'note',
            CASE WHEN n % 3 = 0 OR n > 14 THEN reviewer END, sent_at,
            CASE WHEN n > 14 THEN sent_at + interval '9 hours' END,
            CASE WHEN n > 14 THEN sent_at + interval '9 hours' END,
            CASE WHEN n > 14 THEN reviewer END,
            CASE state WHEN 'verified' THEN 'verified'
                       WHEN 'revision_needed' THEN 'revision_requested' END);
  END LOOP;
END $$;
