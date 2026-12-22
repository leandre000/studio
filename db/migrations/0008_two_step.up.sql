-- Two-step sign-in. A session starts after the password and counts as finished only once
-- `mfa_at` is set. Same rules as 0006: the API may only call these functions.

ALTER TABLE sessions ADD COLUMN mfa_at timestamptz;
ALTER TABLE users ADD COLUMN mfa_last_step bigint;
COMMENT ON COLUMN users.mfa_last_step IS
  'The 30-second step of the last code used, so that no code works twice.';

CREATE POLICY mfa_recovery_codes_sign_in ON mfa_recovery_codes TO CURRENT_USER USING (true);

-- As in 0006, except that a password alone no longer clears earlier failures when a
-- second step follows. Otherwise someone who has the password could guess codes forever.
CREATE OR REPLACE FUNCTION auth_create_session(
  session_id uuid, for_user uuid, session_token_hash bytea, session_csrf bytea,
  from_ip inet, from_user_agent text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE users
     SET failed_logins = CASE WHEN mfa_enabled THEN failed_logins ELSE 0 END,
         first_failed_at = CASE WHEN mfa_enabled THEN first_failed_at END,
         lock_count = CASE WHEN mfa_enabled THEN lock_count ELSE 0 END,
         locked_until = NULL, last_login_at = now()
   WHERE id = for_user AND status = 'active' AND deleted_at IS NULL
     AND (locked_until IS NULL OR locked_until <= now());
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO sessions (id, user_id, token_hash, csrf_secret, ip, user_agent, expires_at)
  VALUES (session_id, for_user, session_token_hash, session_csrf, from_ip, from_user_agent,
    now() + CASE WHEN EXISTS (SELECT FROM user_roles WHERE user_id = for_user AND role <> 'student')
                 THEN interval '12 hours' ELSE interval '30 days' END);
  RETURN true;
END
$$;

-- As in 0006, plus whether the second step is done.
DROP FUNCTION auth_use_session;
CREATE FUNCTION auth_use_session(session_token_hash bytea)
RETURNS TABLE (session_id uuid, user_id uuid, csrf_secret bytea, roles text[],
               mfa_enabled boolean, mfa_passed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE
  last_seen timestamptz;
BEGIN
  SELECT s.id, s.user_id, s.csrf_secret, s.last_seen_at, u.mfa_enabled, s.mfa_at IS NOT NULL,
         ARRAY(SELECT r.role FROM user_roles r WHERE r.user_id = s.user_id ORDER BY r.role)
    INTO session_id, user_id, csrf_secret, last_seen, mfa_enabled, mfa_passed, roles
    FROM sessions s JOIN users u ON u.id = s.user_id
   WHERE s.token_hash = session_token_hash AND s.revoked_at IS NULL AND s.expires_at > now()
     AND u.status = 'active' AND u.deleted_at IS NULL;
  IF NOT FOUND OR last_seen <= now() - (
    CASE WHEN roles <@ ARRAY['student'] THEN interval '7 days' ELSE interval '30 minutes' END
  ) THEN
    RETURN;
  END IF;
  -- Once a minute is enough, and spares the database a write on every request.
  IF last_seen < now() - interval '1 minute' THEN
    UPDATE sessions SET last_seen_at = now() WHERE id = session_id;
  END IF;
  RETURN NEXT;
END
$$;

-- What checking a code needs, for the person signed in.
CREATE FUNCTION auth_mfa_state()
RETURNS TABLE (secret_enc bytea, enabled boolean, last_step bigint, locked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT mfa_secret_enc, mfa_enabled, mfa_last_step, coalesce(locked_until > now(), false)
    FROM users WHERE id = app_user_id() AND status = 'active' AND deleted_at IS NULL
$$;

-- Keeps a secret that does nothing until a code from it is confirmed.
CREATE FUNCTION auth_begin_mfa(new_secret_enc bytea) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE users SET mfa_secret_enc = new_secret_enc, mfa_last_step = NULL
   WHERE id = app_user_id() AND NOT mfa_enabled;
  RETURN FOUND;
END
$$;

-- Finishes sign-in for one session, with a new token so an older copy is worth nothing.
CREATE FUNCTION auth_finish_session(
  finished_session uuid, session_token_hash bytea, session_csrf bytea
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE sessions
     SET mfa_at = now(), token_hash = session_token_hash, csrf_secret = session_csrf
   WHERE id = finished_session AND user_id = app_user_id() AND revoked_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The session has ended';
  END IF;
  UPDATE users
     SET failed_logins = 0, first_failed_at = NULL, lock_count = 0, locked_until = NULL
   WHERE id = app_user_id();
END
$$;
-- Only the functions below may call it, after they have checked a code.
REVOKE EXECUTE ON FUNCTION auth_finish_session FROM PUBLIC;

-- Turns two-step sign-in on. False if it is on already.
CREATE FUNCTION auth_confirm_mfa(
  confirmed_secret_enc bytea, used_step bigint, recovery_hashes text[],
  for_session uuid, session_token_hash bytea, session_csrf bytea
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- The secret is compared, in case it was replaced while the code was being checked.
  UPDATE users SET mfa_enabled = true, mfa_last_step = used_step
   WHERE id = app_user_id() AND NOT mfa_enabled AND mfa_secret_enc = confirmed_secret_enc;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM mfa_recovery_codes WHERE user_id = app_user_id();
  INSERT INTO mfa_recovery_codes (id, user_id, code_hash)
  SELECT gen_random_uuid(), app_user_id(), code_hash FROM unnest(recovery_hashes) AS code_hash;
  PERFORM auth_finish_session(for_session, session_token_hash, session_csrf);
  RETURN true;
END
$$;

-- Accepts a code the API has checked. False if that step, or a later one, was used before.
CREATE FUNCTION auth_pass_mfa(
  used_step bigint, for_session uuid, session_token_hash bytea, session_csrf bytea
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE users SET mfa_last_step = used_step
   WHERE id = app_user_id() AND mfa_enabled AND coalesce(mfa_last_step < used_step, true)
     AND (locked_until IS NULL OR locked_until <= now());
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  PERFORM auth_finish_session(for_session, session_token_hash, session_csrf);
  RETURN true;
END
$$;

-- Accepts a recovery code once. Returns how many are left, or NULL if it is no good.
CREATE FUNCTION auth_use_recovery_code(
  used_code_hash text, for_session uuid, session_token_hash bytea, session_csrf bytea
) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM FROM users
    WHERE id = app_user_id() AND mfa_enabled AND (locked_until IS NULL OR locked_until <= now());
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE mfa_recovery_codes SET used_at = now()
   WHERE user_id = app_user_id() AND code_hash = used_code_hash AND used_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM auth_finish_session(for_session, session_token_hash, session_csrf);
  RETURN (SELECT count(*) FROM mfa_recovery_codes WHERE user_id = app_user_id() AND used_at IS NULL);
END
$$;

-- Turns two-step sign-in off: for oneself, unless the account is staff, or by an
-- administrator for someone who has lost their phone and codes. That also signs them out.
CREATE FUNCTION auth_remove_mfa(for_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF for_user IS DISTINCT FROM app_user_id() AND NOT app_has_role('admin') THEN
    RAISE insufficient_privilege USING MESSAGE = 'Only the person or an administrator can do this';
  END IF;
  IF for_user = app_user_id() AND EXISTS (
    SELECT FROM user_roles WHERE user_id = for_user AND role IN ('reviewer', 'course_lead', 'admin')
  ) THEN
    RETURN false;
  END IF;
  UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL, mfa_last_step = NULL
   WHERE id = for_user AND mfa_enabled AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM mfa_recovery_codes WHERE user_id = for_user;
  IF for_user <> app_user_id() THEN
    UPDATE sessions SET revoked_at = now() WHERE user_id = for_user AND revoked_at IS NULL;
  END IF;
  RETURN true;
END
$$;

REVOKE EXECUTE ON FUNCTION
  auth_use_session, auth_mfa_state, auth_begin_mfa, auth_confirm_mfa, auth_pass_mfa,
  auth_use_recovery_code, auth_remove_mfa
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  auth_use_session, auth_mfa_state, auth_begin_mfa, auth_confirm_mfa, auth_pass_mfa,
  auth_use_recovery_code, auth_remove_mfa
  TO studio_app;
