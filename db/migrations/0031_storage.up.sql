-- How much room files take, and files that nobody can open any more.
ALTER TABLE artifact_versions ADD COLUMN file_gone_at timestamptz;
ALTER TABLE teaching_resources ADD COLUMN file_gone_at timestamptz;
COMMENT ON COLUMN artifact_versions.file_gone_at IS
  'When the file behind it was taken out of storage. What it was called stays.';

-- For everybody who adds a file, so it says nothing about whose files they are.
CREATE FUNCTION files_used() RETURNS TABLE (kind text, files int, bytes bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM set_config('app.whole_person', 'on', true);
  RETURN QUERY
    SELECT 'evidence', count(*)::int, coalesce(sum(v.size_bytes), 0)::bigint
      FROM artifact_versions v WHERE v.file_gone_at IS NULL AND v.state <> 'rejected'
    UNION ALL
    -- Every version of a course points to the same file.
    SELECT 'teaching', count(*)::int, coalesce(sum(once.size_bytes), 0)::bigint
      FROM (SELECT DISTINCT ON (r.storage_key) r.size_bytes FROM teaching_resources r
             WHERE r.file_gone_at IS NULL AND r.state <> 'rejected') AS once;
  PERFORM set_config('app.whole_person', '', true);
END $$;
REVOKE EXECUTE ON FUNCTION files_used FROM PUBLIC;
GRANT EXECUTE ON FUNCTION files_used TO studio_app;

-- Queues files that nobody can open: uploads that were given up, and what was removed a month
-- ago. Returns how many.
CREATE FUNCTION remove_unused_files(moment timestamptz) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  day_ago CONSTANT timestamptz := moment - interval '1 day';
  month_ago CONSTANT timestamptz := moment - interval '30 days';
  keys text[];
  more text[];
BEGIN
  IF NOT app_has_role('system') THEN
    RAISE EXCEPTION 'only the system removes files' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.whole_person', 'on', true);

  WITH gone AS (
    UPDATE artifact_versions v SET file_gone_at = moment
      FROM artifacts a
     WHERE a.id = v.artifact_id AND v.file_gone_at IS NULL
       AND (v.state = 'uploading' AND v.created_at < day_ago OR a.deleted_at < month_ago)
    RETURNING v.storage_key)
  SELECT array_agg(storage_key) INTO keys FROM gone;

  WITH gone AS (
    UPDATE teaching_resources r SET file_gone_at = moment
     WHERE r.file_gone_at IS NULL
       AND (r.state = 'uploading' AND r.created_at < day_ago OR r.deleted_at < month_ago)
       AND NOT EXISTS (SELECT FROM teaching_resources other
                        WHERE other.storage_key = r.storage_key AND other.deleted_at IS NULL
                          AND other.id <> r.id)
    RETURNING r.storage_key)
  SELECT array_agg(DISTINCT storage_key) INTO more FROM gone;

  keys := coalesce(keys, '{}') || coalesce(more, '{}');
  INSERT INTO files_to_remove (storage_key)
  SELECT key || ending FROM unnest(keys) AS key CROSS JOIN (VALUES (''), ('-small')) AS e (ending)
  ON CONFLICT DO NOTHING;
  PERFORM set_config('app.whole_person', '', true);
  RETURN cardinality(keys);
END $$;
REVOKE EXECUTE ON FUNCTION remove_unused_files FROM PUBLIC;
GRANT EXECUTE ON FUNCTION remove_unused_files TO studio_app;
