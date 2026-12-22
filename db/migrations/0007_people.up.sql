-- Managing people, and changing an email address. Same rules as 0006: these run as the
-- owner of the tables, and the API may only call them.

CREATE POLICY email_changes_sign_in ON email_changes TO CURRENT_USER USING (true);

-- 'started', 'taken' if the address belongs to someone, or 'missing' if there is no
-- active account. The link goes to the new address, so using it proves the address.
CREATE FUNCTION auth_start_email_change(
  change_id uuid, for_user uuid, wanted_email citext, change_token_hash bytea
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF for_user IS DISTINCT FROM app_user_id() AND NOT app_has_role('admin') THEN
    RAISE insufficient_privilege USING MESSAGE = 'Only the person or an administrator can do this';
  END IF;
  PERFORM FROM users WHERE id = for_user AND status = 'active' AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;
  PERFORM FROM users WHERE email = wanted_email;
  IF FOUND THEN
    RETURN 'taken';
  END IF;
  -- Earlier links stop working.
  UPDATE email_changes SET expires_at = now()
   WHERE user_id = for_user AND verified_at IS NULL AND expires_at > now();
  INSERT INTO email_changes (id, user_id, new_email, token_hash, expires_at)
  VALUES (change_id, for_user, wanted_email, change_token_hash, now() + interval '30 minutes');
  RETURN 'started';
END
$$;

-- No row if the link is no good, or if someone else took the address meanwhile.
CREATE FUNCTION auth_finish_email_change(change_token_hash bytea)
RETURNS TABLE (user_id uuid, old_email citext)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE
  change email_changes;
BEGIN
  UPDATE email_changes SET verified_at = now()
   WHERE token_hash = change_token_hash AND verified_at IS NULL AND expires_at > now()
  RETURNING * INTO change;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT id, email INTO user_id, old_email FROM users
   WHERE id = change.user_id AND status = 'active' AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  UPDATE users SET email = change.new_email, email_verified_at = now() WHERE id = change.user_id;
  -- A reset link sent to the old address must not outlive it.
  UPDATE password_resets SET used_at = now()
   WHERE password_resets.user_id = change.user_id AND used_at IS NULL;
  RETURN NEXT;
EXCEPTION WHEN unique_violation THEN
  RETURN;
END
$$;

-- Turning an account off ends its sessions and withdraws its invitation. Turning it on
-- again puts it back where it was. False if nothing changed.
CREATE FUNCTION auth_set_active(for_user uuid, active boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_has_role('admin') THEN
    RAISE insufficient_privilege USING MESSAGE = 'Only administrators can do this';
  END IF;
  UPDATE users
     SET status = CASE WHEN NOT active THEN 'deactivated'
                       WHEN password_hash IS NULL THEN 'invited' ELSE 'active' END
   WHERE id = for_user AND deleted_at IS NULL AND (status = 'deactivated') = active;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF NOT active THEN
    UPDATE sessions SET revoked_at = now() WHERE user_id = for_user AND revoked_at IS NULL;
    UPDATE invitations SET revoked_at = now()
     WHERE user_id = for_user AND accepted_at IS NULL AND revoked_at IS NULL;
    UPDATE password_resets SET used_at = now() WHERE user_id = for_user AND used_at IS NULL;
  END IF;
  RETURN true;
END
$$;

-- A fresh 48 hours for someone who has not accepted yet. The earlier link stops working.
CREATE FUNCTION auth_renew_invitation(
  for_user uuid, invitation_id uuid, invitation_token_hash bytea
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_has_role('admin') THEN
    RAISE insufficient_privilege USING MESSAGE = 'Only administrators can invite people';
  END IF;
  PERFORM FROM users WHERE id = for_user AND status = 'invited' AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE invitations SET revoked_at = now()
   WHERE user_id = for_user AND accepted_at IS NULL AND revoked_at IS NULL;
  INSERT INTO invitations (id, user_id, token_hash, invited_by, expires_at)
  VALUES (invitation_id, for_user, invitation_token_hash, app_user_id(),
          now() + interval '48 hours');
  RETURN true;
END
$$;

REVOKE EXECUTE ON FUNCTION
  auth_start_email_change, auth_finish_email_change, auth_set_active, auth_renew_invitation
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  auth_start_email_change, auth_finish_email_change, auth_set_active, auth_renew_invitation
  TO studio_app;
