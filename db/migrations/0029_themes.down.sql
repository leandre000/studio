ALTER TABLE user_prefs NO FORCE ROW LEVEL SECURITY;
UPDATE user_prefs SET theme = 'system' WHERE theme = 'blue';
ALTER TABLE user_prefs FORCE ROW LEVEL SECURITY;
ALTER TABLE user_prefs DROP CONSTRAINT user_prefs_theme_check,
  ADD CONSTRAINT user_prefs_theme_check CHECK (theme IN ('system', 'dark', 'light'));
