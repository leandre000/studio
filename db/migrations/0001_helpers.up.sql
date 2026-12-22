CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- The API sets these two settings at the start of every transaction (TDB 4.4).
-- Unset means nobody is signed in, and every policy then denies access.
CREATE FUNCTION app_user_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
RETURN nullif(current_setting('app.user_id', true), '')::uuid;

-- app.roles is a comma-separated list. Besides the five user roles it can hold
-- 'system', which the API's own job runner uses and no person can be given.
CREATE FUNCTION app_has_role(wanted text) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE
RETURN wanted = ANY (string_to_array(coalesce(current_setting('app.roles', true), ''), ','));

CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
