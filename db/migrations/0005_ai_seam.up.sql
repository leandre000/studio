-- Reserved for later. v1.x writes no rows here and has no AI provider (FR-AIR-001).
CREATE TABLE ai_consents (
  user_id uuid NOT NULL REFERENCES users (id),
  scope text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, scope)
);

CREATE TABLE service_principals (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  scopes jsonb NOT NULL DEFAULT '[]',
  token_hash bytea NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

ALTER TABLE ai_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_consents FORCE ROW LEVEL SECURITY;
ALTER TABLE service_principals ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_principals FORCE ROW LEVEL SECURITY;

CREATE POLICY ai_consents_owner_read ON ai_consents FOR SELECT USING (user_id = app_user_id());
CREATE POLICY service_principals_admin_read ON service_principals FOR SELECT
  USING (app_has_role('admin'));

-- Read only, so nothing can be added until a later release grants it.
GRANT SELECT ON ai_consents TO studio_app;
GRANT SELECT (id, name, scopes, created_by, created_at, revoked_at)
  ON service_principals TO studio_app;
