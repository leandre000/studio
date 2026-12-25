-- Five links an hour for one person, as FR-AUTH-004 and TDB 5.6 ask. The API counts too, but only
-- in its own memory, and a host may run several copies of it. Without this, somebody could fill
-- another person's mailbox, use up the emails of a day, and make each link worthless with the
-- next one. The last link keeps working, and the answer is the same.
CREATE OR REPLACE FUNCTION auth_start_reset(reset_id uuid, for_email citext, reset_token_hash bytea)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  found_user uuid;
BEGIN
  SELECT id INTO found_user FROM users
   WHERE email = for_email AND status = 'active' AND deleted_at IS NULL
     FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF (SELECT count(*) FROM password_resets
       WHERE user_id = found_user AND created_at > now() - interval '1 hour') >= 5 THEN
    RETURN NULL;
  END IF;
  UPDATE password_resets SET used_at = now() WHERE user_id = found_user AND used_at IS NULL;
  INSERT INTO password_resets (id, user_id, token_hash, expires_at)
  VALUES (reset_id, found_user, reset_token_hash, now() + interval '30 minutes');
  RETURN found_user;
END
$$;
