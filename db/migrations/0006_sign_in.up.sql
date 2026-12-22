-- Sign-in has to read what the API may not: password hashes and token hashes. These
-- functions are the only way in. They run as the owner of the tables, and the API may
-- only call them. Tokens arrive already hashed.

ALTER TABLE users
  ADD COLUMN first_failed_at timestamptz,
  ADD COLUMN lock_count int NOT NULL DEFAULT 0;
COMMENT ON COLUMN users.lock_count IS 'Locks since the last sign-in. Each one lasts twice as long.';

-- Row-level security is forced, so even the owner needs a policy.
CREATE POLICY users_sign_in ON users TO CURRENT_USER USING (true);
CREATE POLICY user_roles_sign_in ON user_roles TO CURRENT_USER USING (true);
CREATE POLICY sessions_sign_in ON sessions TO CURRENT_USER USING (true);
CREATE POLICY invitations_sign_in ON invitations TO CURRENT_USER USING (true);
CREATE POLICY password_resets_sign_in ON password_resets TO CURRENT_USER USING (true);

CREATE FUNCTION auth_find_user(wanted_email citext)
RETURNS TABLE (id uuid, password_hash text, locked boolean, mfa_enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.password_hash, coalesce(u.locked_until > now(), false), u.mfa_enabled
    FROM users u
   WHERE u.email = wanted_email AND u.status = 'active' AND u.deleted_at IS NULL
$$;

-- Five failures in 15 minutes lock the account for 15 minutes, then 30, then 60, up to
-- 16 hours. Returns when the lock ends if this failure caused one.
CREATE FUNCTION auth_record_failure(failed_user uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  account users;
BEGIN
  SELECT * INTO STRICT account FROM users WHERE id = failed_user FOR UPDATE;
  -- Another try got here first and locked it.
  IF account.locked_until > now() THEN
    RETURN NULL;
  END IF;
  IF account.first_failed_at IS NULL OR account.first_failed_at < now() - interval '15 minutes' THEN
    account.first_failed_at := now();
    account.failed_logins := 0;
  END IF;
  account.failed_logins := account.failed_logins + 1;
  IF account.failed_logins < 5 THEN
    UPDATE users SET failed_logins = account.failed_logins, first_failed_at = account.first_failed_at
     WHERE id = failed_user;
    RETURN NULL;
  END IF;
  UPDATE users
     SET failed_logins = 0, first_failed_at = NULL, lock_count = account.lock_count + 1,
         locked_until = now() + interval '15 minutes' * power(2, least(account.lock_count, 6))
   WHERE id = failed_user
  RETURNING locked_until INTO account.locked_until;
  RETURN account.locked_until;
END
$$;

-- Longest a session can last: 30 days for people who are only students, 12 hours for
-- everyone else. Refuses an account that is locked or not active.
CREATE FUNCTION auth_create_session(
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

-- Who a session belongs to. Nothing comes back once it has ended or sat unused: 7 days
-- for people who are only students, 30 minutes for everyone else.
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

-- Starts a reset if the address has an active account. Earlier links stop working.
CREATE FUNCTION auth_start_reset(reset_id uuid, for_email citext, reset_token_hash bytea)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  found_user uuid;
BEGIN
  SELECT id INTO found_user FROM users
   WHERE email = for_email AND status = 'active' AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE password_resets SET used_at = now() WHERE user_id = found_user AND used_at IS NULL;
  INSERT INTO password_resets (id, user_id, token_hash, expires_at)
  VALUES (reset_id, found_user, reset_token_hash, now() + interval '30 minutes');
  RETURN found_user;
END
$$;

-- Sets the password, ends every session and lifts any lock. NULL if the link is no good.
CREATE FUNCTION auth_finish_reset(reset_token_hash bytea, new_password_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  found_user uuid;
BEGIN
  UPDATE password_resets p SET used_at = now()
    FROM users u
   WHERE p.token_hash = reset_token_hash AND p.used_at IS NULL AND p.expires_at > now()
     AND u.id = p.user_id AND u.status = 'active' AND u.deleted_at IS NULL
  RETURNING p.user_id INTO found_user;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE users
     SET password_hash = new_password_hash, failed_logins = 0, first_failed_at = NULL,
         lock_count = 0, locked_until = NULL
   WHERE id = found_user;
  UPDATE sessions SET revoked_at = now() WHERE user_id = found_user AND revoked_at IS NULL;
  RETURN found_user;
END
$$;

-- What the invitation page shows before a password is chosen.
CREATE FUNCTION auth_find_invitation(invitation_token_hash bytea)
RETURNS TABLE (email citext, full_name text, invited_by text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.email, u.full_name, inviter.full_name, i.expires_at
    FROM invitations i
    JOIN users u ON u.id = i.user_id
    LEFT JOIN users inviter ON inviter.id = i.invited_by
   WHERE i.token_hash = invitation_token_hash AND i.accepted_at IS NULL AND i.revoked_at IS NULL
     AND i.expires_at > now() AND u.status = 'invited' AND u.deleted_at IS NULL
$$;

-- Opening the emailed link proves the address, so it counts as verified (FR-AUTH-003).
CREATE FUNCTION auth_accept_invitation(invitation_token_hash bytea, new_password_hash text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  found_user uuid;
BEGIN
  UPDATE invitations i SET accepted_at = now()
    FROM users u
   WHERE i.token_hash = invitation_token_hash AND i.accepted_at IS NULL AND i.revoked_at IS NULL
     AND i.expires_at > now() AND u.id = i.user_id AND u.status = 'invited'
     AND u.deleted_at IS NULL
  RETURNING i.user_id INTO found_user;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE users SET password_hash = new_password_hash, status = 'active', email_verified_at = now()
   WHERE id = found_user;
  RETURN found_user;
END
$$;

-- Creates an account that cannot sign in until the invitation is accepted.
CREATE FUNCTION auth_invite_user(
  new_user uuid, new_email citext, new_name text, new_roles text[],
  invitation_id uuid, invitation_token_hash bytea
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_has_role('admin') THEN
    RAISE insufficient_privilege USING MESSAGE = 'Only administrators can invite people';
  END IF;
  INSERT INTO users (id, email, full_name) VALUES (new_user, new_email, new_name);
  INSERT INTO user_roles (user_id, role, granted_by)
  SELECT new_user, role, app_user_id() FROM unnest(new_roles) AS role;
  INSERT INTO invitations (id, user_id, token_hash, invited_by, expires_at)
  VALUES (invitation_id, new_user, invitation_token_hash, app_user_id(),
          now() + interval '48 hours');
END
$$;

-- PostgreSQL lets everyone call a new function unless told otherwise.
REVOKE EXECUTE ON FUNCTION
  auth_find_user, auth_record_failure, auth_create_session, auth_use_session, auth_start_reset,
  auth_finish_reset, auth_find_invitation, auth_accept_invitation, auth_invite_user
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  auth_find_user, auth_record_failure, auth_create_session, auth_use_session, auth_start_reset,
  auth_finish_reset, auth_find_invitation, auth_accept_invitation, auth_invite_user
  TO studio_app;
