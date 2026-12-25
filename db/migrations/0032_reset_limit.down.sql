CREATE OR REPLACE FUNCTION auth_start_reset(reset_id uuid, for_email citext, reset_token_hash bytea)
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
