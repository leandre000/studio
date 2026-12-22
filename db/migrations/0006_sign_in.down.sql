DROP FUNCTION auth_find_user, auth_record_failure, auth_create_session, auth_use_session,
  auth_start_reset, auth_finish_reset, auth_find_invitation, auth_accept_invitation,
  auth_invite_user;
DROP POLICY password_resets_sign_in ON password_resets;
DROP POLICY invitations_sign_in ON invitations;
DROP POLICY sessions_sign_in ON sessions;
DROP POLICY user_roles_sign_in ON user_roles;
DROP POLICY users_sign_in ON users;
ALTER TABLE users DROP COLUMN lock_count, DROP COLUMN first_failed_at;
