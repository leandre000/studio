DROP FUNCTION remove_unused_files, files_used;
ALTER TABLE teaching_resources DROP COLUMN file_gone_at;
ALTER TABLE artifact_versions DROP COLUMN file_gone_at;
