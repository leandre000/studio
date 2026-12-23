-- What is new for somebody, inside the studio (FR-NTF-001). The title of the evidence is not
-- copied here: it is read with the evidence, so it goes when the access to it goes.
CREATE TABLE notifications (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (
    kind IN ('evidence_verified', 'revision_requested', 'new_feedback', 'review_assigned')),
  artifact_id uuid NOT NULL REFERENCES artifacts (id),
  review_item_id uuid REFERENCES review_items (id),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN notifications.review_item_id IS
  'Where staff open it. Empty for students, who open the conversation.';
CREATE INDEX notifications_user_id_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_artifact_id_idx ON notifications (artifact_id);
CREATE INDEX notifications_review_item_id_idx ON notifications (review_item_id);

-- No row means that every email is wanted (FR-NTF-002).
CREATE TABLE notification_prefs (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  feedback_email boolean NOT NULL DEFAULT true,
  reviews_email boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER notification_prefs_updated_at BEFORE UPDATE ON notification_prefs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE notification_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_prefs FORCE ROW LEVEL SECURITY;

CREATE POLICY notifications_owner_read ON notifications FOR SELECT
  USING (user_id = app_user_id());
CREATE POLICY notifications_owner_update ON notifications FOR UPDATE
  USING (user_id = app_user_id());
-- Only about evidence that the sender can see, and never to oneself.
CREATE POLICY notifications_append ON notifications FOR INSERT
  WITH CHECK (read_at IS NULL AND user_id <> app_user_id()
    AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = notifications.artifact_id));

CREATE POLICY notification_prefs_owner ON notification_prefs USING (user_id = app_user_id());
-- The function below reads this table as its owner.
CREATE POLICY notification_prefs_inner ON notification_prefs FOR SELECT
  TO CURRENT_USER USING (true);

-- Whoever causes an email may not read the preferences of the person it goes to.
CREATE FUNCTION wants_email(person uuid, about text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    (SELECT CASE about WHEN 'review_assigned' THEN reviews_email ELSE feedback_email END
       FROM notification_prefs WHERE user_id = person), true)
$$;

GRANT SELECT, INSERT ON notifications TO studio_app;
GRANT UPDATE (read_at) ON notifications TO studio_app;
GRANT SELECT, INSERT, UPDATE ON notification_prefs TO studio_app;
REVOKE EXECUTE ON FUNCTION wants_email FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wants_email TO studio_app;
