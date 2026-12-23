DROP FUNCTION erase_person;
DROP FUNCTION export_person;
DROP POLICY workbook_versions_keep ON workbook_versions;
CREATE POLICY workbook_versions_keep ON workbook_versions AS RESTRICTIVE FOR DELETE
  USING (retained_reason IS NULL AND created_at < now() - interval '30 days');
DROP TABLE files_to_remove;
DO $$
DECLARE policy record;
BEGIN
  FOR policy IN SELECT tablename, policyname FROM pg_policies
                 WHERE policyname LIKE '%\_whole\_person' LOOP
    EXECUTE format('DROP POLICY %I ON %I', policy.policyname, policy.tablename);
  END LOOP;
END $$;
