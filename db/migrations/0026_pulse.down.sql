DROP FUNCTION export_cheers, open_pulse, pulse_cheer, pulse_wins;
DROP TABLE pulse_cheers;
DROP TRIGGER user_prefs_pulse_since ON user_prefs;
DROP FUNCTION user_prefs_pulse_since;
ALTER TABLE user_prefs DROP COLUMN pulse_since;
ALTER TABLE cohorts DROP COLUMN pulse_open;
