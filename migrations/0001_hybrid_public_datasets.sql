PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS dataset_versions (
  id TEXT PRIMARY KEY,
  snapshot_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('staging', 'active', 'superseded', 'failed')),
  manifest_sha256 TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  file_count INTEGER NOT NULL DEFAULT 0,
  row_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  activated_at TEXT
);

CREATE TABLE IF NOT EXISTS dataset_state (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  active_version_id TEXT REFERENCES dataset_versions(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT OR IGNORE INTO dataset_state (singleton, active_version_id) VALUES (1, NULL);

CREATE TABLE IF NOT EXISTS dataset_rows (
  source_sha256 TEXT NOT NULL,
  row_number INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (source_sha256, row_number)
);

CREATE TABLE IF NOT EXISTS dataset_version_files (
  version_id TEXT NOT NULL REFERENCES dataset_versions(id) ON DELETE CASCADE,
  collection TEXT NOT NULL CHECK (collection IN ('payroll', 'thirteenth', 'servers')),
  relative_path TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER,
  r2_key TEXT NOT NULL,
  PRIMARY KEY (version_id, collection, relative_path)
);
CREATE INDEX IF NOT EXISTS dataset_version_files_lookup
  ON dataset_version_files(version_id, collection, relative_path);

CREATE TABLE IF NOT EXISTS dataset_sync_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  file_count INTEGER NOT NULL DEFAULT 0,
  row_count INTEGER NOT NULL DEFAULT 0,
  error_summary TEXT
);

CREATE TABLE IF NOT EXISTS request_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  duration_ms REAL NOT NULL,
  cache_status TEXT NOT NULL DEFAULT 'bypass',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS request_metrics_created_at ON request_metrics(created_at);

CREATE TABLE IF NOT EXISTS monthly_metrics (
  version_id TEXT NOT NULL REFERENCES dataset_versions(id) ON DELETE CASCADE,
  collection TEXT NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  metric_key TEXT NOT NULL,
  metric_value REAL NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY(version_id, collection, year, month, metric_key)
);
