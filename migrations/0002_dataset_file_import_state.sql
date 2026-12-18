ALTER TABLE dataset_version_files ADD COLUMN imported_at TEXT;
CREATE INDEX IF NOT EXISTS dataset_version_files_imported
  ON dataset_version_files(version_id, imported_at);
