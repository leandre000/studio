DROP FUNCTION auth_mfa_state, auth_begin_mfa, auth_confirm_mfa, auth_pass_mfa,
  auth_use_recovery_code, auth_remove_mfa, auth_finish_session, auth_use_session;

-- The versions from 0006.
CREATE OR REPLACE FUNCTION auth_create_session(
  session_id uuid, for_user uuid, session_token_hash bytea, session_csrf bytea,
  from_ip inet, from_user_agent text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE users
     SET failed_logins = 0, first_failed_at = NULL, lock_count = 0, locked_until = NULL,
         last_login_at = now()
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

CREATE FUNCTION auth_use_session(session_token_hash bytea)
RETURNS TABLE (session_id uuid, user_id uuid, csrf_secret bytea, roles text[],
               mfa_enabled boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE
  last_seen timestamptz;
BEGIN
  SELECT s.id, s.user_id, s.csrf_secret, s.last_seen_at, u.mfa_enabled,
         ARRAY(SELECT r.role FROM user_roles r WHERE r.user_id = s.user_id ORDER BY r.role)
    INTO session_id, user_id, csrf_secret, last_seen, mfa_enabled, roles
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

REVOKE EXECUTE ON FUNCTION auth_use_session FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_use_session TO studio_app;

DROP POLICY mfa_recovery_codes_sign_in ON mfa_recovery_codes;
ALTER TABLE users DROP COLUMN mfa_last_step;
ALTER TABLE sessions DROP COLUMN mfa_at;
