ALTER TABLE sync_runs
  ADD COLUMN deactivated integer NOT NULL DEFAULT 0,
  ADD COLUMN watermark timestamptz;
