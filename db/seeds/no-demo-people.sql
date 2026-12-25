-- Takes the made-up people of demo-people.sql and their cohort away again, so that the test site
-- only has whoever was invited. The made-up courses stay, to try the studio with.
SELECT set_config('app.roles', 'admin,system', true);

DO $$
DECLARE
  person uuid;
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
END $$;
