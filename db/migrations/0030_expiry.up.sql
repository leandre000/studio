-- Deletes by itself what has been kept long enough (SRS 6.2, NFR-CMP-002). Students' own work is
-- not among it: an administrator erases that, three years after the programme (docs/policies.md).
CREATE FUNCTION delete_expired(moment timestamptz) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  month_ago CONSTANT timestamptz := moment - interval '30 days';
  year_ago CONSTANT timestamptz := moment - interval '12 months';
  long_over uuid[];
  found_now int;
  deleted int := 0;
BEGIN
  IF NOT app_has_role('system') THEN
    RAISE EXCEPTION 'only the system deletes what has expired' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);

  DELETE FROM sessions WHERE least(expires_at, revoked_at) < month_ago;
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;
  DELETE FROM invitations WHERE expires_at < month_ago;
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;
  DELETE FROM password_resets WHERE expires_at < month_ago;
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;
  DELETE FROM email_changes WHERE expires_at < month_ago;
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;
  DELETE FROM email_outbox WHERE status <> 'pending' AND updated_at < month_ago;
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;

  -- Where somebody was. What they did stays in the audit log.
  DELETE FROM audit_ip WHERE created_at < year_ago;
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;
  DELETE FROM notifications WHERE created_at < year_ago;
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;

  long_over := ARRAY(
    SELECT s.id FROM live_sessions s JOIN cohorts h ON h.id = s.cohort_id
     WHERE h.ends_on < (moment - interval '3 years')::date);
  DELETE FROM exercise_responses r USING exercises x
   WHERE x.id = r.exercise_id AND x.session_id = ANY (long_over);
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;
  DELETE FROM live_participants WHERE session_id = ANY (long_over);
  GET DIAGNOSTICS found_now = ROW_COUNT;
  deleted := deleted + found_now;

  PERFORM set_config('app.whole_person', '', true);
  RETURN deleted;
END $$;
REVOKE EXECUTE ON FUNCTION delete_expired FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_expired TO studio_app;
