CREATE TABLE users (
  id uuid PRIMARY KEY,
  email citext NOT NULL UNIQUE,
  full_name text NOT NULL,
  password_hash text,
  email_verified_at timestamptz,
  mfa_secret_enc bytea,
  mfa_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'invited'
    CHECK (status IN ('invited', 'active', 'locked', 'deactivated')),
  failed_logins int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (NOT mfa_enabled OR mfa_secret_enc IS NOT NULL)
);

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users (id),
  role text NOT NULL
    CHECK (role IN ('student', 'reviewer', 'course_lead', 'admin', 'funder')),
  granted_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  token_hash bytea NOT NULL UNIQUE,
  csrf_secret bytea NOT NULL,
  ip inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE invitations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  token_hash bytea NOT NULL UNIQUE,
  invited_by uuid REFERENCES users (id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invitations_user_id_idx ON invitations (user_id);

CREATE TABLE password_resets (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_user_id_idx ON password_resets (user_id);

CREATE TABLE email_changes (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  new_email citext NOT NULL,
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_changes_user_id_idx ON email_changes (user_id);

CREATE TABLE mfa_recovery_codes (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mfa_recovery_codes_user_id_idx ON mfa_recovery_codes (user_id);

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_resets FORCE ROW LEVEL SECURITY;
ALTER TABLE email_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_changes FORCE ROW LEVEL SECURITY;
ALTER TABLE mfa_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE mfa_recovery_codes FORCE ROW LEVEL SECURITY;

CREATE POLICY users_self_read ON users FOR SELECT USING (id = app_user_id());
CREATE POLICY users_self_update ON users FOR UPDATE USING (id = app_user_id());
CREATE POLICY users_admin ON users USING (app_has_role('admin'));

CREATE POLICY user_roles_self_read ON user_roles FOR SELECT USING (user_id = app_user_id());
CREATE POLICY user_roles_admin ON user_roles USING (app_has_role('admin'));

CREATE POLICY sessions_self_read ON sessions FOR SELECT USING (user_id = app_user_id());
CREATE POLICY sessions_self_update ON sessions FOR UPDATE USING (user_id = app_user_id());
CREATE POLICY sessions_admin ON sessions USING (app_has_role('admin'));

CREATE POLICY invitations_admin ON invitations USING (app_has_role('admin'));

-- password_resets, email_changes and mfa_recovery_codes have no policy and no
-- grant, so the API cannot read them directly. The sign-in functions added with
-- the identity module are the only way in.

-- Column grants keep password hashes, authenticator secrets and token hashes out
-- of reach of ordinary queries, whoever is signed in.
GRANT SELECT (id, email, full_name, email_verified_at, mfa_enabled, status, locked_until,
              last_login_at, created_at, updated_at, deleted_at)
  ON users TO studio_app;
GRANT UPDATE (full_name) ON users TO studio_app;
GRANT SELECT, INSERT, DELETE ON user_roles TO studio_app;
GRANT SELECT (id, user_id, ip, user_agent, created_at, last_seen_at, expires_at, revoked_at)
  ON sessions TO studio_app;
GRANT UPDATE (revoked_at) ON sessions TO studio_app;
GRANT SELECT (id, user_id, invited_by, expires_at, accepted_at, revoked_at, created_at)
  ON invitations TO studio_app;
GRANT UPDATE (revoked_at) ON invitations TO studio_app;
