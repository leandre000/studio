-- What a student has read and cites (FR-WBK-008). One list for all of their workbooks.
CREATE TABLE sources (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users (id),
  authors text[] NOT NULL CHECK (cardinality(authors) > 0),
  year int CHECK (year BETWEEN 1000 AND 2100),
  title text NOT NULL,
  published_in text NOT NULL DEFAULT '',
  url text CHECK (url ~ '^https?://'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sources_owner_id_idx ON sources (owner_id);
COMMENT ON COLUMN sources.authors IS
  'As in a bibliography: "Uwase, A.", or the whole name of an organisation.';
COMMENT ON COLUMN sources.year IS 'Empty when the source has no date.';

CREATE TRIGGER sources_updated_at BEFORE UPDATE ON sources
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE sources FORCE ROW LEVEL SECURITY;
CREATE POLICY sources_owner ON sources USING (owner_id = app_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON sources TO studio_app;
