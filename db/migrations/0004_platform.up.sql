CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  action text NOT NULL,
  target_type text,
  target_id uuid,
  detail jsonb NOT NULL DEFAULT '{}'
);
COMMENT ON TABLE audit_log IS 'Append-only. IDs only: never names, emails or IP addresses.';
CREATE INDEX audit_log_at_idx ON audit_log (at);
CREATE INDEX audit_log_actor_id_at_idx ON audit_log (actor_id, at);
CREATE INDEX audit_log_target_idx ON audit_log (target_type, target_id);

CREATE TABLE audit_ip (
  audit_id bigint PRIMARY KEY REFERENCES audit_log (id),
  ip inet NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE settings IS 'Feature settings, readable before sign-in. Never store secrets here.';

CREATE TABLE email_outbox (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  template text NOT NULL,
  payload_enc bytea,
  dedupe_key text UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN email_outbox.payload_enc IS
  'Encrypted, because invitation and reset links hold live tokens. Cleared once sent.';
CREATE INDEX email_outbox_due_idx ON email_outbox (next_attempt_at) WHERE status = 'pending';

CREATE TABLE user_prefs (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'dark', 'light')),
  calm_mode boolean NOT NULL DEFAULT false,
  reduce_effects boolean NOT NULL DEFAULT false,
  data_saver boolean NOT NULL DEFAULT false,
  pulse_opt_in boolean NOT NULL DEFAULT false,
  sound boolean NOT NULL DEFAULT false,
  haptics boolean NOT NULL DEFAULT false,
  ai_opt_in boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE consents (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (kind IN ('privacy_notice')),
  document_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, document_version)
);

CREATE TRIGGER settings_updated_at BEFORE UPDATE ON settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER email_outbox_updated_at BEFORE UPDATE ON email_outbox
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER user_prefs_updated_at BEFORE UPDATE ON user_prefs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_ip ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_ip FORCE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings FORCE ROW LEVEL SECURITY;
ALTER TABLE email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_outbox FORCE ROW LEVEL SECURITY;
ALTER TABLE user_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_prefs FORCE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents FORCE ROW LEVEL SECURITY;

-- An entry can only be written in the name of the person signed in, or with no
-- actor when nobody is (a failed sign-in, for example).
CREATE POLICY audit_log_append ON audit_log FOR INSERT
  WITH CHECK (actor_id IS NOT DISTINCT FROM app_user_id());
CREATE POLICY audit_log_admin_read ON audit_log FOR SELECT USING (app_has_role('admin'));

CREATE POLICY audit_ip_append ON audit_ip FOR INSERT WITH CHECK (true);
CREATE POLICY audit_ip_admin_read ON audit_ip FOR SELECT USING (app_has_role('admin'));
CREATE POLICY audit_ip_system ON audit_ip USING (app_has_role('system'));

CREATE POLICY settings_read ON settings FOR SELECT USING (true);
CREATE POLICY settings_admin ON settings USING (app_has_role('admin'));

CREATE POLICY email_outbox_append ON email_outbox FOR INSERT WITH CHECK (true);
CREATE POLICY email_outbox_system ON email_outbox USING (app_has_role('system'));

CREATE POLICY user_prefs_owner ON user_prefs USING (user_id = app_user_id());

CREATE POLICY consents_owner_read ON consents FOR SELECT USING (user_id = app_user_id());
CREATE POLICY consents_owner_append ON consents FOR INSERT WITH CHECK (user_id = app_user_id());
CREATE POLICY consents_admin_read ON consents FOR SELECT USING (app_has_role('admin'));

-- No UPDATE or DELETE on audit_log or consents: both are records of what happened.
-- To write an audit entry with its address, take the id from nextval first, because
-- INSERT ... RETURNING needs read access that most people do not have.
GRANT SELECT, INSERT ON audit_log TO studio_app;
GRANT USAGE ON SEQUENCE audit_log_id_seq TO studio_app;
GRANT SELECT, INSERT, DELETE ON audit_ip TO studio_app;
GRANT SELECT, INSERT, UPDATE ON settings TO studio_app;
GRANT SELECT, INSERT, UPDATE ON email_outbox TO studio_app;
GRANT SELECT, INSERT, UPDATE ON user_prefs TO studio_app;
GRANT SELECT, INSERT ON consents TO studio_app;
