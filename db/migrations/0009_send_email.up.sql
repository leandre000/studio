-- The job that sends queued emails has to know the address on the account.
CREATE POLICY users_system_read ON users FOR SELECT USING (app_has_role('system'));
