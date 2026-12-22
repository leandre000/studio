DROP FUNCTION auth_start_email_change, auth_finish_email_change, auth_set_active,
  auth_renew_invitation;
DROP POLICY email_changes_sign_in ON email_changes;
