-- Taking a person's data out, and erasing it (FR-ADM-007, TDB 5.7).

-- Files in storage that nobody needs any more. A job removes them, and tries again when it fails.
CREATE TABLE files_to_remove (
  storage_key text PRIMARY KEY,
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX files_to_remove_due_idx ON files_to_remove (next_attempt_at);
ALTER TABLE files_to_remove ENABLE ROW LEVEL SECURITY;
ALTER TABLE files_to_remove FORCE ROW LEVEL SECURITY;
CREATE POLICY files_to_remove_system ON files_to_remove USING (app_has_role('system'));
GRANT SELECT, UPDATE, DELETE ON files_to_remove TO studio_app;

-- The two functions below see everything about a person. They turn this on while they work,
-- so that no other function of the same owner sees more than before.
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'users', 'user_roles', 'sessions', 'invitations', 'password_resets', 'email_changes',
    'mfa_recovery_codes', 'cohorts', 'staff_cohorts', 'enrollments', 'courses',
    'course_versions', 'modules', 'outcomes', 'consents', 'ai_consents', 'user_prefs',
    'notification_prefs', 'notifications', 'email_outbox', 'audit_log', 'audit_ip',
    'engagement_weeks', 'achievements', 'celebrations', 'sources', 'workbooks',
    'workbook_sections', 'workbook_versions', 'section_reviewers', 'comments', 'artifacts',
    'artifact_versions', 'evidence_links', 'review_items', 'teaching_resources',
    'live_sessions', 'live_participants', 'live_frames', 'exercises', 'exercise_responses',
    'files_to_remove',
    'learning_tracks', 'learning_versions', 'lesson_progress', 'quiz_attempts'
  ] LOOP
    EXECUTE format('CREATE POLICY %I ON %I TO CURRENT_USER
                      USING (current_setting(''app.whole_person'', true) = ''on'')',
                   name || '_whole_person', name);
  END LOOP;
END $$;
-- The rule for students, which now leaves the owner of the table out.
DROP POLICY workbook_versions_keep ON workbook_versions;
CREATE POLICY workbook_versions_keep ON workbook_versions AS RESTRICTIVE FOR DELETE TO studio_app
  USING (retained_reason IS NULL AND created_at < now() - interval '30 days');

-- Everything the studio holds about a person. Of other people it says only that it was not them.
CREATE FUNCTION export_person(person uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE everything jsonb;
BEGIN
  IF NOT app_has_role('admin') THEN
    RAISE EXCEPTION 'only administrators export data' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);
  everything := (SELECT jsonb_build_object(
    'account', jsonb_build_object(
      'id', u.id, 'fullName', u.full_name, 'email', u.email, 'emailVerifiedAt', u.email_verified_at,
      'status', u.status, 'twoStepSignIn', u.mfa_enabled, 'lastLoginAt', u.last_login_at,
      'createdAt', u.created_at,
      'roles', (SELECT jsonb_agg(role ORDER BY role) FROM user_roles WHERE user_id = person)),
    'agreements', (
      SELECT jsonb_agg(jsonb_build_object('what', kind, 'version', document_version,
                                          'at', accepted_at) ORDER BY accepted_at)
        FROM consents WHERE user_id = person),
    'aiAgreements', (
      SELECT jsonb_agg(jsonb_build_object('what', scope, 'at', granted_at, 'until', revoked_at)
                       ORDER BY granted_at)
        FROM ai_consents WHERE user_id = person),
    'choices', (SELECT to_jsonb(p) - 'user_id' FROM user_prefs p WHERE user_id = person),
    'emailChoices', (
      SELECT to_jsonb(p) - 'user_id' FROM notification_prefs p WHERE user_id = person),
    'courses', (
      SELECT jsonb_agg(jsonb_build_object(
               'course', c.code, 'title', c.title, 'version', v.version_no, 'cohort', h.name,
               'joinedAt', e.created_at, 'health', e.health, 'healthReason', e.health_reason)
             ORDER BY c.sequence_no)
        FROM enrollments e JOIN course_versions v ON v.id = e.course_version_id
        JOIN courses c ON c.id = v.course_id JOIN cohorts h ON h.id = e.cohort_id
       WHERE e.user_id = person),
    'staffOf', (
      SELECT jsonb_agg(jsonb_build_object('cohort', h.name, 'role', s.role, 'since', s.created_at)
                       ORDER BY s.created_at)
        FROM staff_cohorts s JOIN cohorts h ON h.id = s.cohort_id WHERE s.staff_id = person),
    'workbooks', (
      SELECT jsonb_agg(jsonb_build_object(
               'module', m.title, 'activeSeconds', w.active_seconds,
               'lastActiveAt', w.last_active_at,
               'sections', (
                 SELECT jsonb_agg(jsonb_build_object(
                          'title', s.title, 'stage', s.maturity, 'words', s.word_count,
                          'text', s.content_md, 'changedAt', s.updated_at,
                          'comments', (
                            SELECT jsonb_agg(jsonb_build_object(
                                     'at', k.created_at, 'about', k.quote, 'text', k.body,
                                     'state', k.state, 'fromThem', k.author_id = person)
                                   ORDER BY k.created_at)
                              FROM comments k WHERE k.section_id = s.id),
                          'keptVersions', (
                            SELECT jsonb_agg(jsonb_build_object(
                                     'at', o.created_at, 'why', o.retained_reason,
                                     'text', o.content_md) ORDER BY o.created_at)
                              FROM workbook_versions o
                             WHERE o.section_id = s.id AND o.retained_reason IS NOT NULL))
                        ORDER BY s.position)
                   FROM workbook_sections s WHERE s.workbook_id = w.id))
             ORDER BY w.created_at)
        FROM workbooks w JOIN modules m ON m.id = w.module_id WHERE w.owner_id = person),
    'evidence', (
      SELECT jsonb_agg(jsonb_build_object(
               'title', a.title, 'description', a.description, 'status', a.status,
               'verifiedVersion', a.verified_version, 'capturedOn', a.captured_on,
               'createdAt', a.created_at, 'deletedAt', a.deleted_at,
               'outcomes', (
                 SELECT jsonb_agg(o.code ORDER BY o.code)
                   FROM evidence_links l JOIN outcomes o ON o.id = l.outcome_id
                  WHERE l.artifact_id = a.id),
               'versions', (
                 SELECT jsonb_agg(jsonb_build_object(
                          'version', f.version_no, 'name', f.file_name, 'type', f.file_type,
                          'bytes', f.size_bytes, 'state', f.state, 'sentAt', f.created_at,
                          'place', f.geo, 'storageKey', f.storage_key) ORDER BY f.version_no)
                   FROM artifact_versions f WHERE f.artifact_id = a.id),
               'reviews', (
                 SELECT jsonb_agg(jsonb_build_object(
                          'version', r.version_no, 'note', r.note, 'sentAt', r.submitted_at,
                          'decision', r.decision, 'decidedAt', r.decided_at)
                        ORDER BY r.submitted_at)
                   FROM review_items r WHERE r.artifact_id = a.id),
               'comments', (
                 SELECT jsonb_agg(jsonb_build_object(
                          'at', k.created_at, 'kind', k.kind, 'text', k.body, 'state', k.state,
                          'fromThem', k.author_id = person) ORDER BY k.created_at)
                   FROM comments k WHERE k.artifact_id = a.id))
             ORDER BY a.created_at)
        FROM artifacts a WHERE a.owner_id = person),
    'commentsToOthers', (
      SELECT jsonb_agg(jsonb_build_object('at', k.created_at, 'kind', k.kind, 'text', k.body)
                       ORDER BY k.created_at)
        FROM comments k
        LEFT JOIN artifacts a ON a.id = k.artifact_id
        LEFT JOIN workbook_sections s ON s.id = k.section_id
        LEFT JOIN workbooks w ON w.id = s.workbook_id
       WHERE k.author_id = person AND coalesce(a.owner_id, w.owner_id) <> person),
    'decisions', (
      SELECT jsonb_agg(jsonb_build_object('at', decided_at, 'decision', decision)
                       ORDER BY decided_at)
        FROM review_items WHERE decided_by = person),
    'sources', (
      SELECT jsonb_agg(to_jsonb(s) - 'id' - 'owner_id' ORDER BY s.created_at)
        FROM sources s WHERE owner_id = person),
    'achievements', (
      SELECT jsonb_agg(jsonb_build_object('what', code, 'at', earned_at) ORDER BY earned_at)
        FROM achievements WHERE user_id = person),
    'celebrations', (
      SELECT jsonb_agg(jsonb_build_object('what', moment, 'seenAt', seen_at) ORDER BY moment)
        FROM celebrations WHERE user_id = person),
    'writingWeeks', (
      SELECT jsonb_agg(to_jsonb(e) - 'user_id' - 'created_at' - 'updated_at' ORDER BY week_start)
        FROM engagement_weeks e WHERE user_id = person),
    'liveSessions', (
      SELECT jsonb_agg(jsonb_build_object(
               'session', l.title, 'joinedAt', p.joined_at, 'leftAt', p.left_at,
               'agreedToShareAt', p.share_consent_at, 'showedName', p.show_name)
             ORDER BY p.joined_at)
        FROM live_participants p JOIN live_sessions l ON l.id = p.session_id
       WHERE p.user_id = person),
    'exercises', (
      SELECT jsonb_agg(jsonb_build_object('exercise', x.title, 'startedAt', r.created_at,
                                          'doneAt', r.done_at) ORDER BY r.created_at)
        FROM exercise_responses r JOIN exercises x ON x.id = r.exercise_id
       WHERE r.user_id = person),
    'hosted', (
      SELECT jsonb_agg(jsonb_build_object('session', title, 'startsAt', starts_at)
                       ORDER BY created_at)
        FROM live_sessions WHERE host_id = person),
    'teachingFiles', (
      SELECT jsonb_agg(jsonb_build_object('title', title, 'name', file_name, 'at', created_at)
                       ORDER BY created_at)
        FROM teaching_resources WHERE uploader_id = person),
    'lessons', (
      SELECT jsonb_agg(jsonb_build_object(
               'track', v.content ->> 'title', 'lesson', lesson ->> 'title',
               'doneAt', p.completed_at) ORDER BY p.completed_at)
        FROM lesson_progress p
        LEFT JOIN learning_versions v ON v.track_id = p.track_id AND v.status = 'published'
        LEFT JOIN jsonb_array_elements(v.content -> 'lessons') lesson
          ON lesson ->> 'id' = p.lesson_id::text
       WHERE p.user_id = person),
    'checks', (
      SELECT jsonb_agg(jsonb_build_object('at', at, 'choice', chosen + 1, 'correct', correct)
                       ORDER BY at)
        FROM quiz_attempts WHERE user_id = person),
    'notifications', (
      SELECT jsonb_agg(jsonb_build_object('what', kind, 'at', created_at, 'readAt', read_at)
                       ORDER BY created_at)
        FROM notifications WHERE user_id = person),
    'emails', (
      SELECT jsonb_agg(jsonb_build_object('what', template, 'sentAt', sent_at) ORDER BY created_at)
        FROM email_outbox WHERE user_id = person),
    'signIns', (
      SELECT jsonb_agg(jsonb_build_object('at', created_at, 'lastSeenAt', last_seen_at,
                                          'address', host(ip), 'browser', user_agent)
                       ORDER BY created_at)
        FROM sessions WHERE user_id = person),
    'log', (
      SELECT jsonb_agg(jsonb_build_object('at', l.at, 'what', l.action, 'address', host(i.ip))
                       ORDER BY l.id)
        FROM audit_log l LEFT JOIN audit_ip i ON i.audit_id = l.id WHERE l.actor_id = person))
    FROM users u WHERE u.id = person AND u.deleted_at IS NULL);
  PERFORM set_config('app.whole_person', '', true);
  RETURN everything;
END $$;

-- Takes a person's work and details away for good. What stays is a row without a name, for the
-- feedback they gave and the files they shared, which belong to others. False if there is nobody.
CREATE FUNCTION erase_person(person uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  is_student boolean;
  works uuid[];
  parts uuid[];
BEGIN
  IF NOT app_has_role('admin') OR person IS NOT DISTINCT FROM app_user_id() THEN
    RAISE EXCEPTION 'only another administrator erases an account' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);
  PERFORM 1 FROM users WHERE id = person AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM set_config('app.whole_person', '', true);
    RETURN false;
  END IF;
  is_student := EXISTS (SELECT 1 FROM enrollments WHERE user_id = person)
             OR EXISTS (SELECT 1 FROM user_roles WHERE user_id = person AND role = 'student');
  works := ARRAY(SELECT id FROM artifacts WHERE owner_id = person);
  parts := ARRAY(SELECT s.id FROM workbook_sections s JOIN workbooks w ON w.id = s.workbook_id
                  WHERE w.owner_id = person);

  -- A link for an upload works for five minutes, so what is still on its way is removed later.
  INSERT INTO files_to_remove (storage_key, next_attempt_at)
  SELECT v.storage_key || ending,
         now() + CASE WHEN v.state = 'ready' THEN interval '0' ELSE interval '10 minutes' END
    FROM artifact_versions v CROSS JOIN (VALUES (''), ('-small')) AS endings (ending)
   WHERE v.artifact_id = ANY (works)
  ON CONFLICT DO NOTHING;

  DELETE FROM live_frames WHERE user_id = person;
  DELETE FROM exercise_responses WHERE user_id = person OR section_id = ANY (parts);
  DELETE FROM live_participants WHERE user_id = person;
  UPDATE live_sessions SET screen = 'blank', spotlight_user_id = NULL
   WHERE spotlight_user_id = person;

  DELETE FROM notifications
   WHERE user_id = person OR artifact_id = ANY (works) OR section_id = ANY (parts);
  DELETE FROM comments WHERE artifact_id = ANY (works) OR section_id = ANY (parts);
  DELETE FROM review_items WHERE artifact_id = ANY (works);
  UPDATE review_items SET assignee_id = NULL WHERE assignee_id = person AND decided_at IS NULL;
  DELETE FROM evidence_links WHERE artifact_id = ANY (works);
  DELETE FROM artifact_versions WHERE artifact_id = ANY (works);
  DELETE FROM artifacts WHERE owner_id = person;
  DELETE FROM section_reviewers WHERE reviewer_id = person OR section_id = ANY (parts);
  DELETE FROM workbooks WHERE owner_id = person;
  DELETE FROM lesson_progress WHERE user_id = person;
  DELETE FROM quiz_attempts WHERE user_id = person;
  DELETE FROM sources WHERE owner_id = person;
  DELETE FROM achievements WHERE user_id = person;
  DELETE FROM celebrations WHERE user_id = person;
  DELETE FROM engagement_weeks WHERE user_id = person;
  DELETE FROM enrollments WHERE user_id = person;

  UPDATE cohorts SET lead_id = NULL WHERE lead_id = person;
  DELETE FROM staff_cohorts WHERE staff_id = person;
  DELETE FROM user_roles WHERE user_id = person;
  DELETE FROM notification_prefs WHERE user_id = person;
  DELETE FROM user_prefs WHERE user_id = person;
  DELETE FROM email_outbox WHERE user_id = person;
  DELETE FROM email_changes WHERE user_id = person;
  DELETE FROM password_resets WHERE user_id = person;
  DELETE FROM mfa_recovery_codes WHERE user_id = person;
  DELETE FROM invitations WHERE user_id = person;
  DELETE FROM sessions WHERE user_id = person;
  -- Where they were, also when somebody tried their password without being signed in.
  DELETE FROM audit_ip i USING audit_log l
   WHERE l.id = i.audit_id
     AND (l.actor_id = person OR (l.actor_id IS NULL AND l.target_id = person));

  UPDATE users
     SET email = id || '@erased.invalid',
         full_name = CASE WHEN is_student THEN 'Former RCIL trainee' ELSE 'Former RCIL staff' END,
         password_hash = NULL, email_verified_at = NULL, mfa_enabled = false,
         mfa_secret_enc = NULL, mfa_last_step = NULL, last_login_at = NULL, failed_logins = 0,
         first_failed_at = NULL, lock_count = 0, locked_until = NULL,
         status = 'deactivated', deleted_at = now()
   WHERE id = person;
  PERFORM set_config('app.whole_person', '', true);
  RETURN true;
END $$;
