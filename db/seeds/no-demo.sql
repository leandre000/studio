-- Takes away everything that demo.sql and demo-people.sql made up. What real people have built
-- on, such as a course version with their students in it, stays.
SELECT set_config('app.roles', 'admin,system', true);

DO $$
DECLARE
  person uuid;
  made_up uuid;
BEGIN
  FOR person IN SELECT id FROM users WHERE email LIKE '%@demo.invalid' LOOP
    PERFORM erase_published(person);
    PERFORM erase_person(person);
  END LOOP;
  -- Only an empty one: somebody may have put real students into it.
  DELETE FROM cohorts c
   WHERE c.id = '019b0000-0000-7000-8000-000000000c01'
     AND NOT EXISTS (SELECT FROM enrollments WHERE cohort_id = c.id)
     AND NOT EXISTS (SELECT FROM staff_cohorts WHERE cohort_id = c.id)
     AND NOT EXISTS (SELECT FROM live_sessions WHERE cohort_id = c.id)
     AND NOT EXISTS (SELECT FROM reports WHERE cohort_id = c.id);

  FOREACH made_up IN ARRAY ARRAY['019b0000-0000-7000-8000-000000001101',
    '019b0000-0000-7000-8000-000000001202', '019b0000-0000-7000-8000-000000001606']::uuid[] LOOP
    BEGIN
      DELETE FROM outcomes WHERE module_id IN
        (SELECT id FROM modules WHERE course_version_id = made_up);
      DELETE FROM modules WHERE course_version_id = made_up;
      DELETE FROM course_versions WHERE id = made_up;
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'course version % is in use', made_up;
    END;
  END LOOP;

  FOREACH made_up IN ARRAY ARRAY['019b0000-0000-7000-8000-0000000b0001',
    '019b0000-0000-7000-8000-0000000b0002', '019b0000-0000-7000-8000-0000000b0003']::uuid[] LOOP
    BEGIN
      DELETE FROM lesson_progress WHERE track_id = made_up;
      DELETE FROM quiz_attempts WHERE track_id = made_up;
      DELETE FROM learning_versions WHERE track_id = made_up;
      DELETE FROM learning_tracks WHERE id = made_up;
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'track % is in use', made_up;
    END;
  END LOOP;
END $$;
