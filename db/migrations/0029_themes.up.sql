-- A theme in RCIL's own colours. "light" is shown as "White".
ALTER TABLE user_prefs DROP CONSTRAINT user_prefs_theme_check,
  ADD CONSTRAINT user_prefs_theme_check CHECK (theme IN ('system', 'blue', 'dark', 'light'));
